import { afterAll, beforeAll, describe, test } from "vitest";
import { execFileSync } from "node:child_process";
import pg from "pg";
import { assert, assertEquals } from "./assert.ts";
import { createDb, type Db } from "../src/lib/db.ts";
import { startPg } from "./pg.ts";

const pgi = startPg();
let db: Db;
let raw: pg.Client;

const sealed = (n: number) => ({ ciphertext: new Uint8Array([n, 1, 2]), iv: new Uint8Array(12), keyVersion: 1 });

describe.skipIf(!pgi)("base de datos", () => {
  beforeAll(async () => {
    execFileSync("node", ["scripts/migrate.mjs"], { env: { ...process.env, DATABASE_URL: pgi!.url }, stdio: "pipe" });
    db = createDb(pgi!.url);
    raw = new pg.Client({ connectionString: pgi!.url });
    await raw.connect();
  });
  afterAll(async () => {
    await raw?.end();
    await db?.close();
    pgi?.stop();
  });

  test("n8n: aislamiento, rotación, caducidad y desconexión",async()=>{
    const u=await db.ensureUser(8301), otro=await db.ensureUser(8302);
    const fin=new Date(Date.now()+60000);
    const clave=(await db.setAgendaKey(u,fin))!;
    const segunda=(await db.setAgendaKey(otro,fin))!;
    assertEquals(await db.verifyAgendaKey(clave),u);
    assertEquals(await db.verifyAccess(clave),null);
    assertEquals(await db.verifySession(clave),null);
    assertEquals(await db.verifyAgendaKey(await db.createSession(u)),null);
    const nuevas=await Promise.all([db.setAgendaKey(u,fin),db.setAgendaKey(u,fin)]);
    assertEquals((await Promise.all(nuevas.map(k=>db.verifyAgendaKey(k!)))).filter(Boolean).length,1);
    assertEquals(await db.verifyAgendaKey(clave),null);
    await db.setAgendaKey(u,null);
    assertEquals(await db.agendaExpiry(u),null);
    assertEquals(await db.verifyAgendaKey(segunda),otro);
    await db.deleteLink(otro);
    assertEquals(await db.verifyAgendaKey(segunda),null);
    assertEquals(await db.verifyAgendaKey((await db.setAgendaKey(u,new Date(1)))!),null);
  });

  test("migración idempotente", () => {
    const out = execFileSync("node", ["scripts/migrate.mjs"], { env: { ...process.env, DATABASE_URL: pgi!.url } }).toString();
    assert(out.includes("al día") && !out.includes("aplicada"));
  });

  test("ensureUser: el mismo userid de Moodle es siempre el mismo usuario", async () => {
    const a = await db.ensureUser(1001);
    const b = await db.ensureUser(1001);
    assertEquals(a, b);
    assert(a !== (await db.ensureUser(1002)));
  });

  test("enlaces: guardar, leer, sustituir y borrar", async () => {
    const u = await db.ensureUser(2001);
    await db.saveLink(u, sealed(1), 30);
    await db.saveLink(u, sealed(2), 30);
    const l = await db.loadLink(u);
    assertEquals(l?.sealed.ciphertext[0], 2);
    assert(l!.expiresAt.getTime() > Date.now() + 29 * 864e5);
    await db.deleteLink(u);
    assertEquals(await db.loadLink(u), null);
  });

  test("RLS: con egela_app un usuario no ve el enlace de otro", async () => {
    const a = await db.ensureUser(3001);
    const b = await db.ensureUser(3002);
    await db.saveLink(a, sealed(9), 30);
    await raw.query("begin");
    await raw.query("set local role egela_app");
    await raw.query("select set_config('app.user_id', $1, true)", [b]);
    const r = await raw.query("select * from egela_links");
    const u = await raw.query("select * from users");
    await raw.query("rollback");
    assertEquals(r.rowCount, 0);
    assertEquals(u.rows.map((x) => x.id), [b]);
  });

  test("RLS: egela_app no puede escribir el enlace de otro usuario", async () => {
    const a = await db.ensureUser(3101);
    const b = await db.ensureUser(3102);
    await raw.query("begin");
    await raw.query("set local role egela_app");
    await raw.query("select set_config('app.user_id', $1, true)", [b]);
    let failed = false;
    try {
      await raw.query("insert into egela_links(user_id, ciphertext, iv, key_version, expires_at) values ($1, '\\x00', $2, 1, now())", [a, Buffer.alloc(12)]);
    } catch {
      failed = true;
    }
    await raw.query("rollback");
    assert(failed);
  });

  test("códigos: un solo uso y caducan", async () => {
    const u = await db.ensureUser(4001);
    await db.createClient({ client_id: "c1", client_name: "Claude", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] });
    const code = await db.createCode({ clientId: "c1", userId: u, redirectUri: "https://claude.ai/api/mcp/auth_callback", codeChallenge: "x", resource: null }, 60);
    assertEquals((await db.consumeCode(code))?.userId, u);
    assertEquals(await db.consumeCode(code), null);
    const old = await db.createCode({ clientId: "c1", userId: u, redirectUri: "r", codeChallenge: "x", resource: null }, -1);
    assertEquals(await db.consumeCode(old), null);
  });

  test("tokens: acceso válido, refresh rota y la reutilización revoca la familia", async () => {
    const u = await db.ensureUser(5001);
    await db.createClient({ client_id: "c2", client_name: "", redirect_uris: ["https://claude.ai/cb"] });
    const t1 = await db.issueTokens("c2", u, new Date(Date.now() + 864e5));
    assertEquals((await db.verifyAccess(t1.access))?.userId, u);
    const t2 = await db.rotateRefresh(t1.refresh, "c2");
    assert(t2 !== null);
    assertEquals(await db.rotateRefresh(t1.refresh, "c2"), null); // reutilización
    assertEquals(await db.verifyAccess(t2!.access), null); // familia revocada
    assertEquals(await db.rotateRefresh(t2!.refresh, "c2"), null);
  });

  test("tokens: refresh de otro cliente no sirve", async () => {
    const u = await db.ensureUser(5101);
    await db.createClient({ client_id: "c3", client_name: "", redirect_uris: ["https://claude.ai/cb"] });
    const t = await db.issueTokens("c3", u, new Date(Date.now() + 864e5));
    assertEquals(await db.rotateRefresh(t.refresh, "otro"), null);
  });

  test("sesiones web y borrado de usuario en cascada", async () => {
    const u = await db.ensureUser(6001);
    await db.saveLink(u, sealed(1), 30);
    const s = await db.createSession(u, 3600);
    assertEquals(await db.verifySession(s), u);
    await db.deleteUser(u);
    assertEquals(await db.verifySession(s), null);
    assertEquals(await db.loadLink(u), null);
  });

  test("límite de peticiones por ventana", async () => {
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await db.rateHit("ip:1.2.3.4", 3, 60));
    assertEquals(results, [true, true, true, false]);
  });

  test("limpieza borra lo caducado", async () => {
    const u = await db.ensureUser(7001);
    await db.saveLink(u, sealed(1), -1);
    await db.cleanup();
    assertEquals(await db.loadLink(u), null);
  });
});
