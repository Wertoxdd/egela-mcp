import { test } from "vitest";
import { assert, assertEquals, assertRejects, assertStringIncludes } from "./assert.ts";
import { openToken, parseKeyring, sealToken } from "../src/lib/crypto.ts";
import { ALLOWED_FUNCTIONS, EgelaAuthError, EgelaClient, EgelaError, flatten } from "../src/lib/egela.ts";
import { redact, safeMessage } from "../src/lib/redact.ts";
import { htmlToText } from "../src/lib/text.ts";
import { BASE, fakeEgela, TOKEN } from "./fake_egela.ts";

const KEY1 = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const KEY2 = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const ring = parseKeyring(JSON.stringify({ 1: KEY1 }), 1);
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

// ---- cifrado ---------------------------------------------------------------

test("cifrado: ida y vuelta", async () => {
  const s = await sealToken(ring, A, TOKEN);
  assertEquals(await openToken(ring, A, s), TOKEN);
  assert(!new TextDecoder().decode(s.ciphertext).includes(TOKEN));
});

test("cifrado: una fila copiada a otro usuario no se descifra", async () => {
  const s = await sealToken(ring, A, TOKEN);
  await assertRejects(() => openToken(ring, B, s));
});

test("cifrado: IV distinto en cada cifrado", async () => {
  const a = await sealToken(ring, A, TOKEN);
  const b = await sealToken(ring, A, TOKEN);
  assert(a.iv.toString() !== b.iv.toString());
  assert(a.ciphertext.toString() !== b.ciphertext.toString());
});

test("cifrado: texto manipulado se rechaza", async () => {
  const s = await sealToken(ring, A, TOKEN);
  s.ciphertext[0] ^= 1;
  await assertRejects(() => openToken(ring, A, s));
});

test("cifrado: rotación de clave mantiene las filas antiguas", async () => {
  const old = await sealToken(ring, A, TOKEN);
  const rotated = parseKeyring(JSON.stringify({ 1: KEY1, 2: KEY2 }), 2);
  assertEquals(await openToken(rotated, A, old), TOKEN);
  assertEquals((await sealToken(rotated, A, TOKEN)).keyVersion, 2);
  const retired = parseKeyring(JSON.stringify({ 2: KEY2 }), 2);
  await assertRejects(() => openToken(retired, A, old), Error, "retirada");
});

test("cifrado: rechaza claves que no son de 32 bytes", () => {
  let failed = false;
  try {
    parseKeyring(JSON.stringify({ 1: btoa("corta") }), 1);
  } catch {
    failed = true;
  }
  assert(failed);
});

// ---- lista cerrada de funciones -------------------------------------------

test("eGela: solo funciones de lectura permitidas", () => {
  assertEquals([...ALLOWED_FUNCTIONS].sort(), [
    "core_calendar_get_action_events_by_timesort",
    "core_course_get_contents",
    "core_enrol_get_users_courses",
    "core_webservice_get_site_info",
    "gradereport_overview_get_course_grades",
    "gradereport_user_get_grade_items",
    "mod_forum_get_forum_discussions",
    "mod_forum_get_forums_by_courses",
  ]);
});

test("eGela: cualquier otra función falla sin hacer ninguna petición", async () => {
  const { impl, calls } = fakeEgela();
  const c = new EgelaClient(TOKEN, impl);
  for (const fn of ["mod_assign_save_submission", "mod_forum_add_discussion_post", "core_message_send_instant_messages", "core_user_update_users"]) {
    await assertRejects(() => c.call(fn), EgelaError, "no permitida");
  }
  assertEquals(calls.length, 0);
});

test("eGela: la lista no se puede ampliar en tiempo de ejecución", () => {
  let threw = false;
  try {
    (ALLOWED_FUNCTIONS as string[]).push("mod_assign_save_submission");
  } catch {
    threw = true;
  }
  assert(threw && ALLOWED_FUNCTIONS.length === 8);
});

test("eGela: el token solo viaja a egela.ehu.eus por HTTPS", async () => {
  const { impl, calls } = fakeEgela();
  const c = new EgelaClient(TOKEN, impl);
  for (const url of [
    "https://evil.example/webservice/pluginfile.php/1/x.pdf",
    "http://egela.ehu.eus/webservice/pluginfile.php/1/x.pdf",
    "https://egela.ehu.eus.evil.example/webservice/pluginfile.php/1/x.pdf",
    "https://egela.ehu.eus:8443/webservice/pluginfile.php/1/x.pdf",
    "https://egela.ehu.eus/login/logout.php",
  ]) {
    await assertRejects(() => c.fetchFile(url, 1000));
  }
  assertEquals(calls.length, 0);
});

test("eGela: no sigue redirecciones con el token", async () => {
  const { impl } = fakeEgela({ redirectFiles: true });
  const c = new EgelaClient(TOKEN, impl);
  await assertRejects(() => c.fetchFile(`${BASE}/webservice/pluginfile.php/1/guia.pdf`, 10_000), EgelaError, "302");
});

test("eGela: las peticiones REST llevan el token en el cuerpo, no en la URL", async () => {
  const { impl, calls } = fakeEgela();
  await new EgelaClient(TOKEN, impl).siteInfo();
  assert(!calls[0].url.includes(TOKEN));
  assertStringIncludes(calls[0].body, `wstoken=${TOKEN}`);
});

test("eGela: token inválido se detecta como error de autenticación", async () => {
  const { impl } = fakeEgela({ tokenValid: false });
  await assertRejects(() => new EgelaClient(TOKEN, impl).siteInfo(), EgelaAuthError);
});

test("eGela: rechaza tokens con formato raro", () => {
  for (const bad of ["", "abc", "x".repeat(200), "abc def ghi jkl mno", "abc&wsfunction=core_x"]) {
    let threw = false;
    try {
      new EgelaClient(bad);
    } catch {
      threw = true;
    }
    assert(threw, bad);
  }
});

test("eGela: tamaño máximo de descarga", async () => {
  const { impl } = fakeEgela();
  await assertRejects(
    () => new EgelaClient(TOKEN, impl).fetchFile(`${BASE}/webservice/pluginfile.php/1/guia.pdf`, 5),
    EgelaError,
    "grande",
  );
});

test("eGela: errores de red sin el token", async () => {
  const boom: typeof fetch = () => Promise.reject(new Error(`fallo en ${BASE}?wstoken=${TOKEN}`));
  const err = await assertRejects(() => new EgelaClient(TOKEN, boom).siteInfo(), EgelaError);
  assert(!err.message.includes(TOKEN));
});

test("flatten: formato de Moodle", () => {
  assertEquals(flatten({ a: 1, b: [5, 6], c: { d: true } }), { a: "1", "b[0]": "5", "b[1]": "6", "c[d]": "1" });
});

// ---- ocultado y HTML -------------------------------------------------------

test("redact: oculta tokens explícitos, parámetros y forma de token", () => {
  const s = `x ${TOKEN} y ?token=abc&wstoken=def z ffffffffffffffffffffffffffffffff`;
  const out = redact(s, TOKEN);
  assert(!out.includes(TOKEN) && !out.includes("token=abc") && !out.includes("ffffffff"));
  assert(!safeMessage(new Error(`fallo ${TOKEN}`)).includes(TOKEN));
});

test("htmlToText: quita scripts, conserva texto y enlaces", () => {
  assertEquals(htmlToText('<p>Ver <a href="https://x.org">esto</a>&nbsp;ya</p><script>alert(1)</script>'), "Ver esto (https://x.org) ya");
  assertEquals(htmlToText("<ul><li>a</li><li>b</li></ul>"), "- a\n- b");
});

test("eGela: función no habilitada da un error claro, no de token", async () => {
  const impl: typeof fetch = async () => Response.json({ exception: "x", errorcode: "accessexception", message: "Excepción al control de acceso" });
  const c = new EgelaClient(TOKEN, impl);
  const { EgelaDisabledError } = await import("../src/lib/egela.ts");
  await assertRejects(() => c.call("gradereport_overview_get_course_grades"), EgelaDisabledError, "no permite");
  await assertRejects(() => c.call("core_webservice_get_site_info"), EgelaAuthError);
});

test("cifrado: EGELA_ENC_KEY sencilla equivale a la versión 1", async () => {
  const { keyringFromEnv } = await import("../src/lib/crypto.ts");
  const prev = { ...process.env };
  delete process.env.EGELA_ENC_KEYS;
  delete process.env.EGELA_ENC_CURRENT;
  process.env.EGELA_ENC_KEY = KEY1 + "\r\n";
  try {
    const r = keyringFromEnv();
    assertEquals(r.current, 1);
    assertEquals(await openToken(r, A, await sealToken(ring, A, TOKEN)), TOKEN);
  } finally {
    process.env = prev;
  }
});
