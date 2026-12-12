// Pruebas de los hallazgos de la revisión de seguridad.
import { test } from "vitest";
import { readFileSync } from "node:fs";
import { assert, assertEquals, assertNotIncludes } from "./assert.ts";
import { validRedirectUri } from "../src/lib/oauth.ts";
import { htmlToText } from "../src/lib/text.ts";
import { clientIpKey } from "../src/lib/net.ts";
import { callTool, createMcpHandler, mcpDeps } from "./mcp_helpers.ts";

test("C1: el formulario de acceso no envía la contraseña sin JavaScript", () => {
  const src = readFileSync(new URL("../src/components/EntrarEgela.astro", import.meta.url), "utf8");
  const inputs = src.match(/<input[^>]*>/g) ?? [];
  assert(inputs.length >= 3);
  for (const i of inputs) assert(!/\sname=/.test(i), `campo con name: ${i}`);
  const forms = src.match(/<form[^>]*>/g) ?? [];
  for (const f of forms) assert(/method="post"/.test(f), `form sin method post: ${f}`);
  const submits = src.match(/<button type="submit"[^>]*>/g) ?? [];
  for (const b of submits) assert(/disabled/.test(b), `botón activo sin JS: ${b}`);
});

test("I1: solo rutas de retorno exactas de Claude, ChatGPT y localhost", () => {
  for (const ok of [
    "https://claude.ai/api/mcp/auth_callback",
    "https://claude.com/api/mcp/auth_callback",
    "https://chatgpt.com/connector_platform_oauth_redirect",
    "https://chatgpt.com/connector/oauth/6mt_L_yi2KyC",
    "http://localhost:6274/oauth/callback",
    "http://127.0.0.1:33418/callback",
    "http://127.0.0.1:5555/callback/a1B2c3",
  ]) assert(validRedirectUri(ok), ok);
  for (const bad of [
    "https://claude.ai/otra",
    "https://chatgpt.com/aip/g-123/oauth/callback",
    "https://gemini.google.com/x",
    "http://localhost:6274/robar",
    "https://chatgpt.com/connector/oauth/../../evil",
  ]) assert(!validRedirectUri(bad), bad);
});

test("I3: leer_documento tiene un límite propio", async () => {
  const m = mcpDeps({ allowHeavy: async () => false });
  const text = await callTool(createMcpHandler(m.deps), "leer_documento", { id: "10:101:0", buscar: "tcp" });
  assert(text.includes("Espera un minuto"), text);
  assertEquals(m.extracted, 0);
});

test("I4: las IPv6 se agrupan por /64", () => {
  assertEquals(clientIpKey("2001:db8:1:2:aaaa::1"), clientIpKey("2001:db8:1:2:bbbb::9"));
  assert(clientIpKey("2001:db8:1:3::1") !== clientIpKey("2001:db8:1:2::1"));
  assertEquals(clientIpKey("1.2.3.4"), "1.2.3.4");
});

test("M6: los enlaces internos de eGela en etiquetas no salen con token", () => {
  const t = htmlToText('<a href="https://egela.ehu.eus/webservice/pluginfile.php/9/x.pdf?token=abc">apuntes</a> y <a href="https://www.wireshark.org">web</a>');
  assertNotIncludes(t, "pluginfile");
  assertNotIncludes(t, "token=");
  assert(t.includes("https://www.wireshark.org"));
});
