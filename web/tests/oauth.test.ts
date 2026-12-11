import { afterAll, beforeAll, describe, test } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { assert, assertEquals, assertStringIncludes } from "./assert.ts";
import { createDb, type Db } from "../src/lib/db.ts";
import { parseKeyring } from "../src/lib/crypto.ts";
import * as oauth from "../src/lib/oauth.ts";
import { fakeEgela, TOKEN } from "./fake_egela.ts";
import { startPg } from "./pg.ts";

const pgi = startPg();
const BASE = "https://egela-mcp.vercel.app";
const CB = "https://claude.ai/api/mcp/auth_callback";
const verifier = "v".repeat(50);
const challenge = createHash("sha256").update(verifier).digest("base64url");
let deps: oauth.OAuthDeps;
let db: Db;

const params = (over: Record<string, string> = {}) =>
  new URLSearchParams({ response_type: "code", client_id: "", redirect_uri: CB, code_challenge: challenge, code_challenge_method: "S256", state: "xyz", ...over });

async function register(uris = [CB]) {
  const r = await oauth.registerClient(deps, { redirect_uris: uris, client_name: "Claude" });
  assertEquals(r.status, 201);
  return (r.body as { client_id: string }).client_id;
}

async function fullFlow() {
  const client_id = await register();
  const b = await oauth.beginAuthorization(deps, params({ client_id }));
  assert(b.ok, JSON.stringify(b));
  const done = await oauth.completeAuthorization(deps, b.transaction, b.nonce, TOKEN);
  assert("redirect" in done, JSON.stringify(done));
  const u = new URL(done.redirect);
  const form = new URLSearchParams({ grant_type: "authorization_code", code: u.searchParams.get("code")!, redirect_uri: CB, client_id, code_verifier: verifier });
  return { client_id, u, form };
}

describe.skipIf(!pgi)("oauth", () => {
  beforeAll(() => {
    execFileSync("node", ["scripts/migrate.mjs"], { env: { ...process.env, DATABASE_URL: pgi!.url }, stdio: "pipe" });
    db = createDb(pgi!.url);
    const key = Buffer.alloc(32, 7).toString("base64");
    deps = { db, baseUrl: BASE, transactionSecret: "t".repeat(40), ring: parseKeyring(JSON.stringify({ 1: key }), 1), fetchImpl: fakeEgela().impl };
  });
  afterAll(async () => {
    await db?.close();
    pgi?.stop();
  });

  test("metadatos del servidor y del recurso", () => {
    const m = oauth.authServerMetadata(BASE);
    assertEquals(m.issuer, BASE);
    assertEquals(m.code_challenge_methods_supported, ["S256"]);
    assertEquals(oauth.protectedResourceMetadata(BASE).resource, `${BASE}/mcp`);
  });

  test("registro: rechaza hosts no permitidos y http fuera de localhost", async () => {
    for (const uri of ["https://evil.example/cb", "http://claude.ai/cb", "https://claude.ai.evil.com/cb", "javascript:alert(1)"]) {
      const r = await oauth.registerClient(deps, { redirect_uris: [uri] });
      assertEquals(r.status, 400, uri);
    }
    assertEquals((await oauth.registerClient(deps, { redirect_uris: ["http://localhost:6274/oauth/callback"] })).status, 201);
  });

  test("autorizar: redirect_uri distinta de la registrada se rechaza sin redirigir", async () => {
    const client_id = await register();
    for (const r of ["https://claude.ai/otra", "https://claude.ai:444/api/mcp/auth_callback", CB + "?x=1"]) {
      const b = await oauth.beginAuthorization(deps, params({ client_id, redirect_uri: r }));
      assert(!b.ok && !("redirect" in b), r);
    }
  });

  test("autorizar: exige PKCE S256 y cliente existente", async () => {
    const client_id = await register();
    assert(!(await oauth.beginAuthorization(deps, params({ client_id, code_challenge_method: "plain" }))).ok);
    assert(!(await oauth.beginAuthorization(deps, params({ client_id, code_challenge: "" }))).ok);
    assert(!(await oauth.beginAuthorization(deps, params({ client_id: "no-existe" }))).ok);
    assert(!(await oauth.beginAuthorization(deps, params({ client_id, resource: "https://otro/mcp" }))).ok);
  });

  test("flujo completo: código → tokens → acceso; state e iss en la redirección", async () => {
    const { u, form } = await fullFlow();
    assertEquals(u.searchParams.get("state"), "xyz");
    assertEquals(u.searchParams.get("iss"), BASE);
    const t = await oauth.exchangeToken(deps, form);
    assertEquals(t.status, 200);
    const body = t.body as { access_token: string; refresh_token: string; token_type: string };
    assertEquals(body.token_type, "Bearer");
    const who = await oauth.verifyBearer(deps, new Request(`${BASE}/mcp`, { headers: { authorization: `Bearer ${body.access_token}` } }));
    assert(who.userId.length > 10);
    // el código no se puede usar dos veces
    assertEquals((await oauth.exchangeToken(deps, form)).status, 400);
  });

  test("PKCE incorrecto → invalid_grant", async () => {
    const { form } = await fullFlow();
    form.set("code_verifier", "w".repeat(50));
    const r = await oauth.exchangeToken(deps, form);
    assertEquals(r.status, 400);
    assertEquals((r.body as { error: string }).error, "invalid_grant");
  });

  test("refresh: rota y la reutilización revoca la familia", async () => {
    const { client_id, form } = await fullFlow();
    const t1 = (await oauth.exchangeToken(deps, form)).body as { refresh_token: string; access_token: string };
    const ref = (rt: string) => new URLSearchParams({ grant_type: "refresh_token", refresh_token: rt, client_id });
    const t2 = await oauth.exchangeToken(deps, ref(t1.refresh_token));
    assertEquals(t2.status, 200);
    assertEquals((await oauth.exchangeToken(deps, ref(t1.refresh_token))).status, 400);
    const a2 = (t2.body as { access_token: string }).access_token;
    let rejected = false;
    try {
      await oauth.verifyBearer(deps, new Request(BASE, { headers: { authorization: `Bearer ${a2}` } }));
    } catch {
      rejected = true;
    }
    assert(rejected);
  });

  test("transacción manipulada o con otra cookie se rechaza", async () => {
    const client_id = await register();
    const b = await oauth.beginAuthorization(deps, params({ client_id }));
    assert(b.ok);
    const [payload, sig] = b.transaction.split(".");
    const tampered = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), r: "https://claude.ai/x" })).toString("base64url") + "." + sig;
    assert("error" in (await oauth.completeAuthorization(deps, tampered, b.nonce, TOKEN)));
    assert("error" in (await oauth.completeAuthorization(deps, b.transaction, "otra-cookie", TOKEN)));
  });

  test("I2: una transacción completada no se puede reutilizar y el nonce no va en claro", async () => {
    const client_id = await register();
    const b = await oauth.beginAuthorization(deps, params({ client_id }));
    assert(b.ok);
    assert(!Buffer.from(b.transaction.split(".")[0], "base64url").toString().includes(b.nonce));
    assert("redirect" in (await oauth.completeAuthorization(deps, b.transaction, b.nonce, TOKEN)));
    assert("error" in (await oauth.completeAuthorization(deps, b.transaction, b.nonce, TOKEN)));
  });

  test("token de eGela inválido: error claro y sin código", async () => {
    const client_id = await register();
    const b = await oauth.beginAuthorization(deps, params({ client_id }));
    assert(b.ok);
    const bad = await oauth.completeAuthorization({ ...deps, fetchImpl: fakeEgela({ tokenValid: false }).impl }, b.transaction, b.nonce, TOKEN);
    assert("error" in bad);
    assertStringIncludes(bad.error, "eGela");
    // tras un token malo se puede reintentar con la misma transacción
    assert("redirect" in (await oauth.completeAuthorization(deps, b.transaction, b.nonce, TOKEN)));
  });

  test("sesión web con el token de eGela", async () => {
    const s = await oauth.startSession(deps, TOKEN);
    assert(typeof s === "string");
    assert((await db.verifySession(s as string)) !== null);
  });
});
