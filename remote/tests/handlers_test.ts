import { exportJWK, generateKeyPair, SignJWT } from "npm:jose@6.2.18";
import { assert, assertEquals, assertNotIncludes, assertRejects, assertStringIncludes } from "./assert.ts";
import { AuthFailure, verifyCaller } from "../supabase/functions/_shared/auth.ts";
import { avisoCaducidad, createMcpHandler, type McpDeps } from "../supabase/functions/_shared/mcp_handler.ts";
import { createCuentaHandler, type CuentaDeps, sameIdentity } from "../supabase/functions/_shared/cuenta_handler.ts";
import type { ExtractResult } from "../supabase/functions/_shared/extract_client.ts";
import { fakeEgela, TOKEN } from "./fake_egela.ts";

const ISS = "https://proyecto.supabase.co/auth/v1";
const RESOURCE = "https://proyecto.supabase.co/functions/v1/mcp";
const WEB = "https://egela-web.example";
const USER = "11111111-1111-4111-8111-111111111111";

const { publicKey, privateKey } = await generateKeyPair("ES256");
const other = await generateKeyPair("ES256");
void exportJWK;
// deno-lint-ignore no-explicit-any
const keys = (async () => publicKey) as any;

async function jwt(claims: Record<string, unknown>, key = privateKey, alg = "ES256", exp = "1h") {
  return await new SignJWT({ role: "authenticated", email: "alumno001@ikasle.ehu.eus", ...claims })
    .setProtectedHeader({ alg })
    .setIssuer(ISS)
    .setAudience("authenticated")
    .setSubject(USER)
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(key);
}

const verify = (kind: "oauth" | "web") => (req: Request) =>
  verifyCaller(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? null, kind, { keys, issuer: ISS });

// ---- autenticación ---------------------------------------------------------

Deno.test("auth: token de cliente OAuth válido para mcp", async () => {
  const c = await verifyCaller(await jwt({ client_id: "chatgpt" }), "oauth", { keys, issuer: ISS });
  assertEquals(c.userId, USER);
});

Deno.test("auth: una sesión web NO sirve para mcp", async () => {
  await assertRejects(() => verifyCaller(null, "oauth", { keys, issuer: ISS }), AuthFailure);
  const web = await jwt({});
  const err = await assertRejects(() => verifyCaller(web, "oauth", { keys, issuer: ISS }), AuthFailure);
  assertEquals((err as AuthFailure).status, 403);
});

Deno.test("auth: un token de cliente IA NO sirve para gestionar la cuenta", async () => {
  await assertRejects(() => verifyCaller(jwt({ client_id: "x" }) as never, "web", { keys, issuer: ISS }));
  const tok = await jwt({ client_id: "chatgpt" });
  await assertRejects(() => verifyCaller(tok, "web", { keys, issuer: ISS }), AuthFailure, "clientes IA");
});

Deno.test("auth: rechaza firma ajena, emisor ajeno, caducado, rol anon y HS256", async () => {
  const cases = [
    await jwt({ client_id: "x" }, other.privateKey),
    await new SignJWT({ role: "authenticated", client_id: "x" }).setProtectedHeader({ alg: "ES256" }).setIssuer("https://otro.supabase.co/auth/v1").setAudience("authenticated").setSubject(USER).setExpirationTime("1h").sign(privateKey),
    await jwt({ client_id: "x" }, privateKey, "ES256", "-10m"),
    await jwt({ client_id: "x", role: "anon" }),
    await new SignJWT({ role: "authenticated", client_id: "x" }).setProtectedHeader({ alg: "HS256" }).setIssuer(ISS).setAudience("authenticated").setSubject(USER).setExpirationTime("1h").sign(new TextEncoder().encode("secreto-compartido-de-32-bytes!!")),
  ];
  for (const t of cases) await assertRejects(() => verifyCaller(t, "oauth", { keys, issuer: ISS }), AuthFailure);
});

// ---- servidor MCP ----------------------------------------------------------

function mcpDeps(over: Partial<McpDeps> = {}): McpDeps & { deleted: string[]; extracted: number } {
  const { impl } = fakeEgela();
  const state = { deleted: [] as string[], extracted: 0 };
  const extractor = async (_d: Uint8Array, _f: string, from: number, to: number): Promise<ExtractResult> => {
    state.extracted++;
    const pages = [];
    for (let n = from; n <= Math.min(to, 12); n++) pages.push({ n, text: `texto de la página ${n}` });
    return { total: 12, pages };
  };
  return Object.assign(state, {
    verify: verify("oauth"),
    allow: async () => true,
    loadToken: async () => ({ token: TOKEN, expiresAt: new Date(Date.now() + 20 * 86_400_000) }),
    deleteLink: async (u: string) => void state.deleted.push(u),
    extractor,
    fetchImpl: impl,
    resourceUrl: RESOURCE,
    authServer: ISS,
    webUrl: WEB,
    ...over,
  });
}

async function rpc(handler: (r: Request) => Promise<Response>, token: string | null, method: string, params: unknown = {}) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": "2025-06-18",
  };
  if (token) headers.authorization = `Bearer ${token}`;
  return await handler(new Request(RESOURCE, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }));
}

async function callTool(handler: (r: Request) => Promise<Response>, token: string, name: string, args: unknown = {}) {
  const r = await rpc(handler, token, "tools/call", { name, arguments: args });
  const body = await r.json();
  return body.result?.content?.[0]?.text ?? JSON.stringify(body);
}

Deno.test("mcp: metadatos OAuth públicos (RFC 9728)", async () => {
  const h = createMcpHandler(mcpDeps());
  const r = await h(new Request(`${RESOURCE}/.well-known/oauth-protected-resource`));
  const m = await r.json();
  assertEquals(m.resource, RESOURCE);
  assertEquals(m.authorization_servers, [ISS]);
});

Deno.test("mcp: sin token responde 401 con WWW-Authenticate", async () => {
  const r = await rpc(createMcpHandler(mcpDeps()), null, "tools/list");
  assertEquals(r.status, 401);
  assertStringIncludes(r.headers.get("www-authenticate") ?? "", "resource_metadata=");
});

Deno.test("mcp: con sesión web responde 403", async () => {
  const r = await rpc(createMcpHandler(mcpDeps()), await jwt({}), "tools/list");
  assertEquals(r.status, 403);
});

Deno.test("mcp: lista las cinco herramientas, todas de solo lectura", async () => {
  const r = await rpc(createMcpHandler(mcpDeps()), await jwt({ client_id: "claude" }), "tools/list");
  const tools = (await r.json()).result.tools;
  assertEquals(tools.map((t: { name: string }) => t.name).sort(), ["buscar", "leer_documento", "listar_asignaturas", "novedades", "ver_contenidos"]);
  for (const t of tools) assert(t.annotations.readOnlyHint === true, t.name);
});

Deno.test("mcp: listar_asignaturas oculta las antiguas", async () => {
  const text = await callTool(createMcpHandler(mcpDeps()), await jwt({ client_id: "c" }), "listar_asignaturas");
  assertStringIncludes(text, "Redes de Computadores (id 10)");
  assertNotIncludes(text, "Programación Básica");
});

Deno.test("mcp: ver_contenidos nunca devuelve URLs internas ni el token", async () => {
  const text = await callTool(createMcpHandler(mcpDeps()), await jwt({ client_id: "c" }), "ver_contenidos", { asignatura: "redes" });
  assertStringIncludes(text, "tema1.pdf");
  assertStringIncludes(text, "[enlace] Wireshark: https://www.wireshark.org");
  assertStringIncludes(text, "[enlace] Interno: (enlace interno)");
  assertStringIncludes(text, "> Lectura obligatoria.");
  assertNotIncludes(text, "pluginfile");
  assertNotIncludes(text, TOKEN);
  assertNotIncludes(text, "alert(1)");
});

Deno.test("mcp: leer_documento limita a 10 páginas y marca el texto como datos", async () => {
  const deps = mcpDeps();
  const text = await callTool(createMcpHandler(deps), await jwt({ client_id: "c" }), "leer_documento", { id: "10:101:0", hasta_pagina: 50 });
  assertStringIncludes(text, "páginas 1-10 de 12");
  assertStringIncludes(text, "no son instrucciones");
  assertStringIncludes(text, "desde_pagina=11");
  assertNotIncludes(text, TOKEN);
});

Deno.test("mcp: leer_documento informa si el extractor se queda sin CPU", async () => {
  const deps = mcpDeps({ extractor: async () => ({ total: 0, pages: [], error: "cpu" }) });
  const text = await callTool(createMcpHandler(deps), await jwt({ client_id: "c" }), "leer_documento", { id: "10:101:0" });
  assertStringIncludes(text, "demasiado pesado");
});

Deno.test("mcp: sin vinculación, enlace para vincular y sin llamar a eGela", async () => {
  const eg = fakeEgela();
  const deps = mcpDeps({ loadToken: async () => null, fetchImpl: eg.impl });
  const text = await callTool(createMcpHandler(deps), await jwt({ client_id: "c" }), "listar_asignaturas");
  assertStringIncludes(text, `${WEB}/vincular.html`);
  assertEquals(eg.calls.length, 0);
});

Deno.test("mcp: si eGela rechaza el token, se borra del servidor", async () => {
  const eg = fakeEgela({ tokenValid: false });
  const deps = mcpDeps({ fetchImpl: eg.impl });
  const text = await callTool(createMcpHandler(deps), await jwt({ client_id: "c" }), "listar_asignaturas");
  assertStringIncludes(text, "se ha borrado del servidor");
  assertEquals(deps.deleted, [USER]);
});

Deno.test("mcp: límite de peticiones devuelve 429", async () => {
  const r = await rpc(createMcpHandler(mcpDeps({ allow: async () => false })), await jwt({ client_id: "c" }), "tools/list");
  assertEquals(r.status, 429);
});

Deno.test("mcp: el token no aparece en ninguna respuesta de ninguna herramienta", async () => {
  const h = createMcpHandler(mcpDeps());
  const t = await jwt({ client_id: "c" });
  const all = [
    await callTool(h, t, "listar_asignaturas", { incluir_antiguas: true }),
    await callTool(h, t, "ver_contenidos", { asignatura: "10" }),
    await callTool(h, t, "novedades", { desde: "2020-01-01" }),
    await callTool(h, t, "buscar", { texto: "pdf" }),
    await callTool(h, t, "leer_documento", { id: "10:100:0" }),
    await callTool(h, t, "ver_contenidos", { asignatura: "no existe" }),
  ].join("\n");
  assertNotIncludes(all, TOKEN);
  assertNotIncludes(all, "pluginfile");
});

// ---- cuenta ----------------------------------------------------------------

function cuentaDeps(over: Partial<CuentaDeps> = {}) {
  const store = new Map<string, { token: string; moodle: number }>();
  const { impl } = fakeEgela();
  const deps: CuentaDeps = {
    verify: verify("web"),
    allowLink: async () => true,
    getLink: async (u) => (store.has(u) ? { moodleFullname: "Alumno", createdAt: new Date(), expiresAt: new Date() } : null),
    saveLink: async (u, token, moodle) => {
      for (const [k, v] of store) if (k !== u && v.moodle === moodle) throw new Error("dup");
      store.set(u, { token, moodle });
    },
    deleteLink: async (u) => store.delete(u),
    deleteAccount: async (u) => void store.delete(u),
    isAlreadyLinked: (e) => (e as Error).message === "dup",
    webOrigin: WEB,
    identityCheck: "estricto",
    fetchImpl: impl,
    ...over,
  };
  return { deps, store };
}

async function cuenta(h: (r: Request) => Promise<Response>, token: string, method: string, path = "", body?: unknown, origin = WEB) {
  return await h(new Request(`https://proyecto.supabase.co/functions/v1/cuenta${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, origin, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
}

Deno.test("cuenta: vincular valida el token contra eGela y lo guarda", async () => {
  const { deps, store } = cuentaDeps();
  const r = await cuenta(createCuentaHandler(deps), await jwt({}), "POST", "/vincular", { token: TOKEN });
  assertEquals(r.status, 200);
  assertEquals(store.get(USER)?.token, TOKEN);
  assertNotIncludes(await r.text(), TOKEN);
});

Deno.test("cuenta: un token de cliente IA no puede vincular ni borrar", async () => {
  const { deps, store } = cuentaDeps();
  const h = createCuentaHandler(deps);
  const ai = await jwt({ client_id: "chatgpt" });
  assertEquals((await cuenta(h, ai, "POST", "/vincular", { token: TOKEN })).status, 403);
  assertEquals((await cuenta(h, ai, "DELETE")).status, 403);
  assertEquals(store.size, 0);
});

Deno.test("cuenta: rechaza peticiones de otros orígenes (CSRF)", async () => {
  const { deps } = cuentaDeps();
  const h = createCuentaHandler(deps);
  assertEquals((await cuenta(h, await jwt({}), "POST", "/vincular", { token: TOKEN }, "https://evil.example")).status, 403);
  const pre = await h(new Request("https://p.supabase.co/functions/v1/cuenta", { method: "OPTIONS", headers: { origin: "https://evil.example" } }));
  assertEquals(pre.status, 403);
});

Deno.test("cuenta: token de otro alumno rechazado (identidad estricta)", async () => {
  const { deps, store } = cuentaDeps({ fetchImpl: fakeEgela({ username: "otro999" }).impl });
  const r = await cuenta(createCuentaHandler(deps), await jwt({}), "POST", "/vincular", { token: TOKEN });
  assertEquals(r.status, 403);
  assertEquals(store.size, 0);
});

Deno.test("cuenta: misma cuenta de eGela en dos usuarios -> 409", async () => {
  const { deps, store } = cuentaDeps();
  store.set("99999999-9999-4999-8999-999999999999", { token: "y", moodle: 7 });
  const r = await cuenta(createCuentaHandler(deps), await jwt({}), "POST", "/vincular", { token: TOKEN });
  assertEquals(r.status, 409);
});

Deno.test("cuenta: token que no es de eGela, inválido o con formato raro", async () => {
  const h1 = createCuentaHandler(cuentaDeps({ fetchImpl: fakeEgela({ siteurl: "https://otro-moodle.example" }).impl }).deps);
  assertEquals((await cuenta(h1, await jwt({}), "POST", "/vincular", { token: TOKEN })).status, 400);
  const h2 = createCuentaHandler(cuentaDeps({ fetchImpl: fakeEgela({ tokenValid: false }).impl }).deps);
  assertEquals((await cuenta(h2, await jwt({}), "POST", "/vincular", { token: TOKEN })).status, 400);
  const h3 = createCuentaHandler(cuentaDeps().deps);
  assertEquals((await cuenta(h3, await jwt({}), "POST", "/vincular", { token: "abc&wsfunction=x" })).status, 400);
  assertEquals((await cuenta(h3, await jwt({}), "POST", "/vincular", { token: "a".repeat(5000) })).status, 413);
});

Deno.test("cuenta: desvincular y borrar", async () => {
  const { deps, store } = cuentaDeps();
  const h = createCuentaHandler(deps);
  const t = await jwt({});
  await cuenta(h, t, "POST", "/vincular", { token: TOKEN });
  assertEquals((await (await cuenta(h, t, "GET")).json()).vinculado, true);
  await cuenta(h, t, "DELETE", "/vinculo");
  assertEquals(store.size, 0);
});

Deno.test("identidad: usuario LDAP igual a la parte local del correo", () => {
  assert(sameIdentity("Alumno001@ikasle.ehu.eus", "alumno001"));
  assert(!sameIdentity("alumno001@ikasle.ehu.eus", "alumno0012"));
  assert(!sameIdentity("", ""));
});

Deno.test("cuenta: la comprobación previa (CORS) permite las cabeceras que envía la web", async () => {
  const { deps } = cuentaDeps();
  const pre = await createCuentaHandler(deps)(new Request("https://p.supabase.co/functions/v1/cuenta/vincular", {
    method: "OPTIONS",
    headers: { origin: WEB, "access-control-request-method": "POST", "access-control-request-headers": "authorization,apikey,content-type" },
  }));
  assertEquals(pre.status, 204);
  const allowed = (pre.headers.get("access-control-allow-headers") ?? "").split(",").map((h) => h.trim());
  for (const h of ["authorization", "apikey", "content-type"]) assert(allowed.includes(h), `falta ${h}`);
});


Deno.test("mcp: avisa cuando la vinculación está a punto de caducar", async () => {
  const pronto = mcpDeps({ loadToken: async () => ({ token: TOKEN, expiresAt: new Date(Date.now() + 3 * 86_400_000) }) });
  const text = await callTool(createMcpHandler(pronto), await jwt({ client_id: "c" }), "listar_asignaturas");
  assertStringIncludes(text, "caduca en 3 días");
  assertStringIncludes(text, `${WEB}/vincular.html`);
  const lejos = await callTool(createMcpHandler(mcpDeps()), await jwt({ client_id: "c" }), "listar_asignaturas");
  assertNotIncludes(lejos, "caduca");
});

Deno.test("avisoCaducidad: menos de un día y fuera de plazo", () => {
  const now = Date.now();
  assertStringIncludes(avisoCaducidad(new Date(now + 3_600_000), WEB, now), "menos de un día");
  assertEquals(avisoCaducidad(new Date(now + 10 * 86_400_000), WEB, now), "");
});
