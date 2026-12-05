// Acceso a Postgres con el rol propio `egela_app` (no el rol de servicio).
// Toda consulta sobre vinculaciones va en una transacción con app.user_id fijado:
// RLS impide tocar filas de otro usuario aunque el código fallara.

import { postgres } from "./deps.ts";
import { env, LINK_DAYS } from "./config.ts";
import { type Keyring, openToken, sealToken } from "./crypto.ts";

// deno-lint-ignore no-explicit-any
type Sql = any;

let sql: Sql | undefined;

export function db(): Sql {
  sql ??= postgres(env("EGELA_DB_URL"), {
    prepare: false, // obligatorio con el pooler en modo transacción
    max: 1,
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: "require",
    onnotice: () => {},
  });
  return sql;
}

export interface LinkInfo {
  moodleFullname: string | null;
  createdAt: Date;
  expiresAt: Date;
}

// deno-lint-ignore no-explicit-any
export async function asUser<T>(userId: string, fn: (tx: any) => Promise<T>, conn: Sql = db()): Promise<T> {
  return await conn.begin(async (tx: Sql) => {
    await tx`select set_config('app.user_id', ${userId}, true)`;
    return await fn(tx);
  });
}

export async function rateHit(bucket: string, windowSql: string, limit: number, conn: Sql = db()): Promise<boolean> {
  const [row] = await conn`select private.rate_hit(${bucket}, ${windowSql}::interval, ${limit}) as ok`;
  return Boolean(row?.ok);
}

export async function getLinkInfo(userId: string, conn?: Sql): Promise<LinkInfo | null> {
  return await asUser(userId, async (tx) => {
    const [row] = await tx`
      select moodle_fullname, created_at, expires_at
      from private.egela_links where user_id = ${userId} and expires_at > now()`;
    return row ? { moodleFullname: row.moodle_fullname, createdAt: row.created_at, expiresAt: row.expires_at } : null;
  }, conn);
}

export interface LoadedLink {
  token: string;
  expiresAt: Date;
}

/** Devuelve el token descifrado y su caducidad, o null si no hay vinculación vigente. */
export async function loadToken(ring: Keyring, userId: string, conn?: Sql): Promise<LoadedLink | null> {
  const row = await asUser(userId, async (tx) => {
    const [r] = await tx`
      update private.egela_links set last_used_at = now()
      where user_id = ${userId} and expires_at > now()
      returning ciphertext, iv, key_version, expires_at`;
    return r;
  }, conn);
  if (!row) return null;
  const token = await openToken(ring, userId, {
    ciphertext: new Uint8Array(row.ciphertext),
    iv: new Uint8Array(row.iv),
    keyVersion: row.key_version,
  });
  return { token, expiresAt: new Date(row.expires_at) };
}

export class AlreadyLinkedElsewhere extends Error {}

export async function saveLink(
  ring: Keyring,
  userId: string,
  token: string,
  moodleUserid: number,
  moodleFullname: string,
  conn?: Sql,
): Promise<void> {
  const sealed = await sealToken(ring, userId, token);
  try {
    await asUser(userId, async (tx) => {
      await tx`
        insert into private.egela_links
          (user_id, moodle_userid, moodle_fullname, ciphertext, iv, key_version, created_at, expires_at)
        values
          (${userId}, ${moodleUserid}, ${moodleFullname}, ${sealed.ciphertext}, ${sealed.iv}, ${sealed.keyVersion},
           now(), now() + make_interval(days => ${LINK_DAYS}))
        on conflict (user_id) do update set
          moodle_userid = excluded.moodle_userid,
          moodle_fullname = excluded.moodle_fullname,
          ciphertext = excluded.ciphertext,
          iv = excluded.iv,
          key_version = excluded.key_version,
          created_at = now(),
          expires_at = excluded.expires_at,
          last_used_at = null`;
    }, conn);
  } catch (err) {
    // 23505: el id de Moodle ya está vinculado a otra cuenta (restricción unique).
    if ((err as { code?: string }).code === "23505") throw new AlreadyLinkedElsewhere();
    throw err;
  }
}

export async function deleteLink(userId: string, conn?: Sql): Promise<boolean> {
  return await asUser(userId, async (tx) => {
    const rows = await tx`delete from private.egela_links where user_id = ${userId} returning 1`;
    return rows.length > 0;
  }, conn);
}

export async function deleteAccount(userId: string, conn?: Sql): Promise<void> {
  await asUser(userId, async (tx) => {
    await tx`select private.delete_own_user()`;
  }, conn);
}
