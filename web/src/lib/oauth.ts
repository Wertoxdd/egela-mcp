// Servidor de autorización OAuth 2.1 propio (registro dinámico, código + PKCE S256, refresh rotatorio).
// La identidad es la cuenta de eGela: el navegador obtiene el token de eGela directamente y aquí
// solo se recibe ese token. La contraseña de eGela nunca llega a este servidor.

import { createHash } from "node:crypto";
import { ALLOWED_REDIRECTS, EGELA_URL, LINK_DAYS, TTL } from "./config.ts";
import { hmacSha256, type Keyring, randomToken, sealToken, sha256Hex, timingSafeEqual } from "./crypto.ts";
import type { Db } from "./db.ts";
import { EgelaAuthError, EgelaClient, EgelaError } from "./egela.ts";
import { safeMessage } from "./redact.ts";

export interface OAuthDeps {
  db: Db;
  baseUrl: string;
  transactionSecret: string;
  ring: Keyring;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export interface JsonResult {
  status: number;
  body: unknown;
}

export class BearerError extends Error {}

const now = (d: OAuthDeps) => (d.now ?? Date.now)();
const B64URL = /^[A-Za-z0-9_-]+$/;

export function authServerMetadata(base: string) {
  return {
    issuer: base,
    authorization_endpoint: `${base}/autorizar`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    revocation_endpoint: `${base}/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["egela"],
    authorization_response_iss_parameter_supported: true,
  };
}

export function protectedResourceMetadata(base: string) {
  return {
    resource: `${base}/mcp`,
    authorization_servers: [base],
    bearer_methods_supported: ["header"],
    scopes_supported: ["egela"],
    resource_name: "eGela (UPV/EHU)",
  };
}

/** Un redirect_uri es válido si coincide con host y ruta exactos de un cliente conocido (http solo en localhost). */
export function validRedirectUri(uri: unknown): uri is string {
  if (typeof uri !== "string" || uri.length > 500) return false;
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.hash || u.username || u.password || u.search) return false;
  if (u.href !== uri) return false; // sin normalizaciones (../, mayúsculas, puertos por defecto)
  return ALLOWED_REDIRECTS.some((r) =>
    r.hosts.includes(u.hostname) &&
    r.path.test(u.pathname) &&
    (r.http ? u.protocol === "http:" || u.protocol === "https:" : u.protocol === "https:" && u.port === "")
  );
}

const err = (status: number, error: string, error_description?: string): JsonResult => ({
  status,
  body: error_description ? { error, error_description } : { error },
});

export async function registerClient(d: OAuthDeps, body: unknown): Promise<JsonResult> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const uris = b.redirect_uris;
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > 5 || !uris.every(validRedirectUri)) {
    return err(400, "invalid_redirect_uri", "Las direcciones de retorno no están permitidas.");
  }
  const method = b.token_endpoint_auth_method ?? "none";
  if (method !== "none") return err(400, "invalid_client_metadata", "Solo se admiten clientes públicos (PKCE).");
  const client_name = typeof b.client_name === "string" ? b.client_name.slice(0, 100) : "";
  const client_id = randomToken(16);
  await d.db.createClient({ client_id, client_name, redirect_uris: uris as string[] });
  return {
    status: 201,
    body: {
      client_id,
      client_id_issued_at: Math.floor(now(d) / 1000),
      client_name,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
  };
}

// ---- transacción de autorización (firmada, ligada a una cookie) ---------------

interface Tx {
  c: string; // client_id
  r: string; // redirect_uri
  cc: string; // code_challenge
  s: string | null; // state
  res: string | null; // resource
  n: string; // SHA-256 del nonce de la cookie (el nonce en sí solo va en la cookie)
  exp: number;
}

async function sign(d: OAuthDeps, payload: string): Promise<string> {
  return Buffer.from(await hmacSha256(d.transactionSecret, new TextEncoder().encode(payload))).toString("base64url");
}

async function openTx(d: OAuthDeps, transaction: string, nonce: string): Promise<Tx | null> {
  const [payload, sig] = String(transaction).split(".");
  if (!payload || !sig || !B64URL.test(payload) || !B64URL.test(sig)) return null;
  const expected = Buffer.from(await sign(d, payload));
  if (!timingSafeEqual(new Uint8Array(expected), new Uint8Array(Buffer.from(sig)))) return null;
  let tx: Tx;
  try {
    tx = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (tx.exp < now(d) / 1000) return null;
  const a = Buffer.from(await sha256Hex(String(nonce ?? ""))), b = Buffer.from(String(tx.n));
  if (!timingSafeEqual(new Uint8Array(a), new Uint8Array(b))) return null;
  return tx;
}

export type BeginResult =
  | { ok: true; transaction: string; nonce: string; clientName: string; redirectHost: string }
  | { ok: false; error: string };

export async function beginAuthorization(d: OAuthDeps, p: URLSearchParams): Promise<BeginResult> {
  const fail = (error: string): BeginResult => ({ ok: false, error });
  if (p.get("response_type") !== "code") return fail("La aplicación ha pedido un tipo de respuesta no admitido.");
  const client = await d.db.getClient(p.get("client_id") ?? "");
  if (!client) return fail("La aplicación que intenta conectarse no está registrada. Vuelve a añadir el conector.");
  const redirect = p.get("redirect_uri") ?? (client.redirect_uris.length === 1 ? client.redirect_uris[0] : "");
  if (!client.redirect_uris.includes(redirect)) return fail("La dirección de retorno no coincide con la registrada.");
  const cc = p.get("code_challenge") ?? "";
  if (p.get("code_challenge_method") !== "S256" || cc.length < 43 || cc.length > 128 || !B64URL.test(cc)) {
    return fail("Falta la protección PKCE (S256).");
  }
  const resource = p.get("resource");
  if (resource && resource.replace(/\/+$/, "") !== `${d.baseUrl}/mcp`) return fail("El recurso pedido no es este conector.");
  const state = p.get("state");
  if (state && state.length > 1000) return fail("Parámetro state demasiado largo.");

  const nonce = randomToken(24);
  const tx: Tx = { c: client.client_id, r: redirect, cc, s: state, res: resource, n: await sha256Hex(nonce), exp: Math.floor(now(d) / 1000) + TTL.transactionSeconds };
  const payload = Buffer.from(JSON.stringify(tx)).toString("base64url");
  return {
    ok: true,
    transaction: `${payload}.${await sign(d, payload)}`,
    nonce,
    clientName: client.client_name,
    redirectHost: new URL(redirect).hostname,
  };
}

/** Comprueba el token de eGela, guarda la vinculación cifrada y devuelve el id interno del usuario. */
export async function linkEgela(d: OAuthDeps, egelaToken: string): Promise<{ userId: string } | { error: string }> {
  let info: { userid?: unknown; siteurl?: unknown };
  try {
    const c = new EgelaClient(String(egelaToken ?? "").trim(), d.fetchImpl);
    info = await c.siteInfo();
  } catch (e) {
    if (e instanceof EgelaAuthError) return { error: "eGela no ha aceptado el token. Vuelve a entrar con tu usuario y contraseña." };
    if (e instanceof EgelaError) return { error: `No se ha podido comprobar tu cuenta de eGela: ${safeMessage(e)}` };
    return { error: "No se puede contactar con eGela ahora mismo. Prueba en unos minutos." };
  }
  const moodleId = Number(info.userid);
  if (!Number.isSafeInteger(moodleId) || moodleId <= 0) return { error: "eGela ha devuelto una respuesta inesperada." };
  if (info.siteurl && String(info.siteurl).replace(/\/+$/, "") !== EGELA_URL) return { error: "El token no es de eGela." };
  const userId = await d.db.ensureUser(moodleId);
  await d.db.saveLink(userId, await sealToken(d.ring, userId, String(egelaToken).trim()), LINK_DAYS);
  return { userId };
}

export async function completeAuthorization(
  d: OAuthDeps,
  transaction: string,
  cookieNonce: string,
  egelaToken: string,
): Promise<{ redirect: string } | { error: string }> {
  const tx = await openTx(d, transaction, cookieNonce);
  if (!tx) return { error: "La solicitud ha caducado o no es válida. Vuelve a empezar desde Claude o ChatGPT." };
  const linked = await linkEgela(d, egelaToken);
  if ("error" in linked) return linked; // la transacción sigue valiendo para reintentar
  // Un solo uso: una transacción ya completada no vale aunque no haya caducado.
  if (!(await d.db.rateHit(`tx:${tx.n}`, 1, TTL.transactionSeconds * 2))) {
    return { error: "Esta solicitud ya se ha usado. Vuelve a empezar desde Claude o ChatGPT." };
  }
  const code = await d.db.createCode({ clientId: tx.c, userId: linked.userId, redirectUri: tx.r, codeChallenge: tx.cc, resource: tx.res });
  const u = new URL(tx.r);
  u.searchParams.set("code", code);
  if (tx.s) u.searchParams.set("state", tx.s);
  u.searchParams.set("iss", d.baseUrl);
  return { redirect: u.toString() };
}

function tokenBody(t: { access: string; refresh: string; expiresIn: number }) {
  return { access_token: t.access, token_type: "Bearer", expires_in: t.expiresIn, refresh_token: t.refresh, scope: "egela" };
}

export async function exchangeToken(d: OAuthDeps, form: URLSearchParams): Promise<JsonResult> {
  const grant = form.get("grant_type");
  const clientId = form.get("client_id") ?? "";
  if (!clientId || !(await d.db.getClient(clientId))) return err(401, "invalid_client");

  if (grant === "authorization_code") {
    const data = await d.db.consumeCode(form.get("code") ?? "");
    if (!data || data.clientId !== clientId) return err(400, "invalid_grant");
    if ((form.get("redirect_uri") ?? data.redirectUri) !== data.redirectUri) return err(400, "invalid_grant");
    const verifier = form.get("code_verifier") ?? "";
    if (verifier.length < 43 || verifier.length > 128) return err(400, "invalid_grant", "code_verifier no válido");
    const computed = createHash("sha256").update(verifier).digest("base64url");
    if (!timingSafeEqual(new Uint8Array(Buffer.from(computed)), new Uint8Array(Buffer.from(data.codeChallenge)))) {
      return err(400, "invalid_grant");
    }
    const link = await d.db.loadLink(data.userId);
    if (!link) return err(400, "invalid_grant", "La conexión con eGela ha caducado.");
    return { status: 200, body: tokenBody(await d.db.issueTokens(clientId, data.userId, link.expiresAt)) };
  }

  if (grant === "refresh_token") {
    const t = await d.db.rotateRefresh(form.get("refresh_token") ?? "", clientId);
    return t ? { status: 200, body: tokenBody(t) } : err(400, "invalid_grant");
  }

  return err(400, "unsupported_grant_type");
}

export async function verifyBearer(d: OAuthDeps, req: Request): Promise<{ userId: string }> {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(h);
  if (!m) throw new BearerError("Falta el token de acceso.");
  const who = await d.db.verifyAccess(m[1]);
  if (!who) throw new BearerError("Token de acceso no válido o caducado.");
  return { userId: who.userId };
}

/** Sesión web para «Mis datos»: misma comprobación con eGela, sin cliente OAuth. */
export async function startSession(d: OAuthDeps, egelaToken: string): Promise<string | { error: string }> {
  const linked = await linkEgela(d, egelaToken);
  if ("error" in linked) return linked;
  return d.db.createSession(linked.userId);
}
