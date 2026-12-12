// Acceso a Postgres (Neon en producción). Los valores secretos (tokens OAuth, sesiones)
// solo se guardan como SHA-256; los tokens de eGela, cifrados (crypto.ts).

import pg from "pg";
import { randomUUID } from "node:crypto";
import { randomToken, type Sealed, sha256Hex } from "./crypto.ts";
import { TTL } from "./config.ts";

export interface ClientRow {
  client_id: string;
  client_name: string;
  redirect_uris: string[];
}

export interface CodeData {
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  resource: string | null;
}

export interface IssuedTokens {
  access: string;
  refresh: string;
  expiresIn: number;
}

export interface Db {
  setAgendaKey(userId: string, expiresAt: Date | null): Promise<string | null>;
  verifyAgendaKey(key: string): Promise<string | null>;
  agendaExpiry(userId: string): Promise<Date | null>;
  ensureUser(moodleUserid: number): Promise<string>;
  saveLink(userId: string, sealed: Sealed, days: number): Promise<void>;
  loadLink(userId: string): Promise<{ sealed: Sealed; expiresAt: Date; createdAt: Date } | null>;
  deleteLink(userId: string): Promise<void>;
  deleteUser(userId: string): Promise<void>;
  createClient(c: ClientRow): Promise<void>;
  getClient(clientId: string): Promise<ClientRow | null>;
  createCode(d: CodeData, ttlSeconds?: number): Promise<string>;
  consumeCode(code: string): Promise<CodeData | null>;
  issueTokens(clientId: string, userId: string, maxExpiry: Date, family?: string): Promise<IssuedTokens>;
  verifyAccess(token: string): Promise<{ userId: string; clientId: string } | null>;
  rotateRefresh(refresh: string, clientId: string): Promise<IssuedTokens | null>;
  revokeToken(token: string): Promise<void>;
  revokeUser(userId: string): Promise<void>;
  createSession(userId: string, ttlSeconds?: number): Promise<string>;
  verifySession(token: string): Promise<string | null>;
  rateHit(key: string, limit: number, windowSec: number): Promise<boolean>;
  cleanup(): Promise<void>;
  close(): Promise<void>;
}

const sec = (s: number) => new Date(Date.now() + s * 1000);

export function createDb(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 3, idleTimeoutMillis: 10_000 });
  const q = (text: string, values: unknown[] = []) => pool.query(text, values);

  /** Operación de un usuario con RLS: rol egela_app y app.user_id fijados solo en esta transacción. */
  async function asUser<T>(userId: string, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("set local role egela_app");
      await c.query("select set_config('app.user_id', $1, true)", [userId]);
      const r = await fn(c);
      await c.query("commit");
      return r;
    } catch (e) {
      await c.query("rollback").catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }

  async function insertToken(kind: string, family: string, clientId: string | null, userId: string, expires: Date) {
    const value = randomToken();
    await q(
      "insert into oauth_tokens(token_hash, kind, family, client_id, user_id, expires_at) values ($1,$2,$3,$4,$5,$6)",
      [await sha256Hex(value), kind, family, clientId, userId, expires],
    );
    return value;
  }

  async function issueTokens(clientId: string, userId: string, maxExpiry: Date, family = randomUUID()): Promise<IssuedTokens> {
    const accessExp = new Date(Math.min(sec(TTL.accessSeconds).getTime(), maxExpiry.getTime()));
    const access = await insertToken("access", family, clientId, userId, accessExp);
    const refresh = await insertToken("refresh", family, clientId, userId, maxExpiry);
    return { access, refresh, expiresIn: Math.max(1, Math.floor((accessExp.getTime() - Date.now()) / 1000)) };
  }

  return {
    async ensureUser(moodleUserid) {
      const r = await q(
        `insert into users(moodle_userid) values ($1)
         on conflict (moodle_userid) do update set moodle_userid = excluded.moodle_userid
         returning id`,
        [moodleUserid],
      );
      return r.rows[0].id;
    },

    async saveLink(userId, s, days) {
      await asUser(userId, (c) =>
        c.query(
          `insert into egela_links(user_id, ciphertext, iv, key_version, expires_at)
           values ($1, $2, $3, $4, now() + make_interval(days => $5))
           on conflict (user_id) do update set ciphertext = excluded.ciphertext, iv = excluded.iv,
             key_version = excluded.key_version, created_at = now(), expires_at = excluded.expires_at`,
          [userId, Buffer.from(s.ciphertext), Buffer.from(s.iv), s.keyVersion, days],
        )
      );
    },

    async loadLink(userId) {
      const r = await asUser(userId, (c) =>
        c.query("select ciphertext, iv, key_version, expires_at, created_at from egela_links where user_id = $1 and expires_at > now()", [userId])
      );
      const row = r.rows[0];
      if (!row) return null;
      return {
        sealed: { ciphertext: new Uint8Array(row.ciphertext), iv: new Uint8Array(row.iv), keyVersion: row.key_version },
        expiresAt: row.expires_at,
        createdAt: row.created_at,
      };
    },

    async deleteLink(userId) {
      await asUser(userId, (c) => c.query("delete from egela_links where user_id = $1", [userId]));
      await q("update oauth_tokens set revoked = true where user_id = $1 and kind <> 'session'", [userId]);
    },

    async deleteUser(userId) {
      await asUser(userId, (c) => c.query("delete from users where id = $1", [userId]));
    },

    async createClient(c) {
      await q("insert into oauth_clients(client_id, client_name, redirect_uris) values ($1,$2,$3)", [c.client_id, c.client_name, c.redirect_uris]);
    },

    async getClient(clientId) {
      const r = await q("select client_id, client_name, redirect_uris from oauth_clients where client_id = $1", [clientId]);
      return r.rows[0] ?? null;
    },

    async createCode(d, ttlSeconds = TTL.codeSeconds) {
      const code = randomToken();
      await q(
        "insert into oauth_codes(code_hash, client_id, user_id, redirect_uri, code_challenge, resource, expires_at) values ($1,$2,$3,$4,$5,$6,$7)",
        [await sha256Hex(code), d.clientId, d.userId, d.redirectUri, d.codeChallenge, d.resource, sec(ttlSeconds)],
      );
      return code;
    },

    async consumeCode(code) {
      const r = await q(
        "delete from oauth_codes where code_hash = $1 returning client_id, user_id, redirect_uri, code_challenge, resource, expires_at",
        [await sha256Hex(code)],
      );
      const row = r.rows[0];
      if (!row || row.expires_at.getTime() <= Date.now()) return null;
      return { clientId: row.client_id, userId: row.user_id, redirectUri: row.redirect_uri, codeChallenge: row.code_challenge, resource: row.resource };
    },

    issueTokens,

    async verifyAccess(token) {
      const r = await q(
        "select user_id, client_id from oauth_tokens where token_hash = $1 and kind = 'access' and not revoked and expires_at > now()",
        [await sha256Hex(token)],
      );
      return r.rows[0] ? { userId: r.rows[0].user_id, clientId: r.rows[0].client_id } : null;
    },

    async rotateRefresh(refresh, clientId) {
      const hash = await sha256Hex(refresh);
      const r = await q("select family, client_id, user_id, expires_at, revoked from oauth_tokens where token_hash = $1 and kind = 'refresh'", [hash]);
      const row = r.rows[0];
      if (!row || row.client_id !== clientId) return null;
      if (row.revoked) {
        // Reutilización de un refresh ya rotado: posible robo. Se revoca toda la familia.
        await q("update oauth_tokens set revoked = true where family = $1", [row.family]);
        return null;
      }
      if (row.expires_at.getTime() <= Date.now()) return null;
      const upd = await q("update oauth_tokens set revoked = true where token_hash = $1 and not revoked", [hash]);
      if (upd.rowCount !== 1) return null; // carrera: otro canje ganó
      await q("update oauth_tokens set revoked = true where family = $1 and kind = 'access'", [row.family]);
      return issueTokens(clientId, row.user_id, row.expires_at, row.family);
    },

    async revokeToken(token) {
      const r = await q("select family from oauth_tokens where token_hash = $1", [await sha256Hex(token)]);
      if (r.rows[0]) await q("update oauth_tokens set revoked = true where family = $1", [r.rows[0].family]);
    },

    async revokeUser(userId) {
      await q("update oauth_tokens set revoked = true where user_id = $1", [userId]);
    },

    // Namespace distinct from the plain SHA-256 digests used by OAuth and browser sessions.
    // No original credential or calendar content is stored. deleteLink revokes all access rows.
    async setAgendaKey(userId, expiresAt) {
      const key = expiresAt ? "agenda_" + randomToken() : null;
      const c = await pool.connect();
      try {
        await c.query("begin");
        await c.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["agenda:" + userId]);
        await c.query("delete from oauth_tokens where user_id=$1 and kind='access' and client_id is null and token_hash like 'n8n:%'", [userId]);
        if (key) {
          await c.query(
            "insert into oauth_tokens(token_hash, kind, family, client_id, user_id, expires_at) values ($1,'access',$2,null,$3,$4)",
            ["n8n:" + await sha256Hex(key), randomUUID(), userId, expiresAt],
          );
        }
        await c.query("commit");
        return key;
      } catch (e) {
        await c.query("rollback").catch(() => {});
        throw e;
      } finally {
        c.release();
      }
    },
    async verifyAgendaKey(key) {
      if (!/^agenda_[A-Za-z0-9_-]{43}$/.test(key)) return null;
      const r = await q(
        "select user_id from oauth_tokens where token_hash=$1 and kind='access' and client_id is null and not revoked and expires_at>now()",
        ["n8n:" + await sha256Hex(key)],
      );
      return r.rows[0]?.user_id ?? null;
    },
    async agendaExpiry(userId) {
      const r = await q(
        "select max(expires_at) as expiry from oauth_tokens where user_id=$1 and kind='access' and client_id is null and token_hash like 'n8n:%' and not revoked and expires_at>now()",
        [userId],
      );
      return r.rows[0]?.expiry ?? null;
    },

    async createSession(userId, ttlSeconds = TTL.sessionSeconds) {
      return insertToken("session", randomUUID(), null, userId, sec(ttlSeconds));
    },

    async verifySession(token) {
      const r = await q(
        "select user_id from oauth_tokens where token_hash = $1 and kind = 'session' and not revoked and expires_at > now()",
        [await sha256Hex(token)],
      );
      return r.rows[0]?.user_id ?? null;
    },

    async rateHit(key, limit, windowSec) {
      const win = Math.floor(Date.now() / 1000 / windowSec) * windowSec; // inicio de la ventana en segundos Unix
      const r = await q(
        `insert into rate_limits(key, window_start, count) values ($1, $2, 1)
         on conflict (key, window_start) do update set count = rate_limits.count + 1
         returning count`,
        [key, win],
      );
      return r.rows[0].count <= limit;
    },

    async cleanup() {
      await q("delete from egela_links where expires_at <= now()");
      await q("delete from oauth_codes where expires_at <= now()");
      await q("delete from oauth_tokens where expires_at <= now() - interval '1 day'");
      await q("delete from rate_limits where window_start < extract(epoch from now())::bigint - 86400");
      // Clientes registrados que nunca llegaron a tener tokens: fuera a las 24 h.
      await q("delete from oauth_clients c where created_at < now() - interval '1 day' and not exists (select 1 from oauth_tokens t where t.client_id = c.client_id) and not exists (select 1 from oauth_codes o where o.client_id = c.client_id)");
    },

    close: () => pool.end(),
  };
}

let shared: Db | null = null;
/** Pool compartido entre peticiones de la misma instancia. */
export function db(): Db {
  if (!shared) {
    const url = process.env.DATABASE_URL?.trim();
    if (!url) throw new Error("Falta la variable de entorno DATABASE_URL");
    shared = createDb(url);
  }
  return shared;
}
