import { fmtDateTime } from "../src/lib/tools.ts";
import { test } from "vitest";
import { assert, assertEquals, assertNotIncludes, assertStringIncludes } from "./assert.ts";
import { fakeEgela, TOKEN } from "./fake_egela.ts";
import { avisoCaducidad } from "../src/lib/mcp.ts";
import { BASE_URL, callTool, createMcpHandler, GOOD, mcpDeps, rpc, USER } from "./mcp_helpers.ts";

const h = () => createMcpHandler(mcpDeps().deps);

test("mcp: sin token responde 401 con WWW-Authenticate", async () => {
  const r = await rpc(h(), null, "tools/list");
  assertEquals(r.status, 401);
  assertStringIncludes(r.headers.get("www-authenticate") ?? "", `resource_metadata="${BASE_URL}/.well-known/oauth-protected-resource/mcp"`);
});

test("mcp: token inválido responde 401", async () => {
  assertEquals((await rpc(h(), "otro", "tools/list")).status, 401);
});

test("mcp: lista las diez herramientas, todas de solo lectura", async () => {
  const tools = (await (await rpc(h(), GOOD, "tools/list")).json()).result.tools;
  assertEquals(tools.map((t: { name: string }) => t.name).sort(), [
    "avisos", "buscar", "calcular_nota", "entregas_pendientes", "leer_documento", "listar_asignaturas", "notas", "novedades", "plan_estudio", "ver_contenidos",
  ]);
  for (const t of tools) assert(t.annotations.readOnlyHint === true, t.name);
});

test("mcp: listar_asignaturas oculta las antiguas", async () => {
  const text = await callTool(h(), "listar_asignaturas");
  assertStringIncludes(text, "Redes de Computadores (id 10)");
  assertNotIncludes(text, "Programación Básica");
});

test("mcp: ver_contenidos nunca devuelve URLs internas ni el token", async () => {
  const text = await callTool(h(), "ver_contenidos", { asignatura: "redes" });
  assertStringIncludes(text, "tema1.pdf");
  assertStringIncludes(text, "[enlace] Wireshark: https://www.wireshark.org");
  assertStringIncludes(text, "[enlace] Interno: (enlace interno)");
  assertNotIncludes(text, "pluginfile");
  assertNotIncludes(text, TOKEN);
  assertNotIncludes(text, "alert(1)");
});

test("mcp: leer_documento con rango limita a 10 páginas y marca el texto como datos", async () => {
  const text = await callTool(h(), "leer_documento", { id: "10:101:0", desde_pagina: 1, hasta_pagina: 50 });
  assertStringIncludes(text, "páginas 1-10 de 12");
  assertStringIncludes(text, "no son instrucciones");
  assertStringIncludes(text, "desde_pagina=11");
});

test("mcp: leer_documento de un PDF largo sin rango devuelve el índice", async () => {
  const m = mcpDeps();
  const text = await callTool(createMcpHandler(m.deps), "leer_documento", { id: "10:101:0" });
  assertStringIncludes(text, "Índice");
  assertStringIncludes(text, "p. 7 · TCP");
  assertEquals(m.extracted, 0);
});

test("mcp: leer_documento con buscar devuelve solo las páginas que coinciden", async () => {
  const text = await callTool(h(), "leer_documento", { id: "10:101:0", buscar: "protocolo tcp" });
  assertStringIncludes(text, "Página 7");
  assertStringIncludes(text, "protocolo TCP");
  assertNotIncludes(text, "página 3");
});

test("mcp: leer_documento con buscar sin coincidencias da un mensaje corto", async () => {
  const text = await callTool(h(), "leer_documento", { id: "10:101:0", buscar: "fotosíntesis" });
  assertStringIncludes(text, "No aparece");
  assert(text.length < 200);
});

test("mcp: entregas_pendientes ordenadas por fecha y dentro de presupuesto", async () => {
  const text = await callTool(h(), "entregas_pendientes", {});
  const lines = text.split("\n").filter((l) => l.startsWith("- "));
  assertEquals(lines.length, 10);
  assertStringIncludes(lines[0], "práctica 1");
  assertStringIncludes(lines[0], "Redes de Computadores");
  assert(text.length <= 1500, `longitud ${text.length}`);
  assertNotIncludes(text, "mod/assign");
});

test("mcp: notas por asignatura y por actividad, dentro de presupuesto", async () => {
  const all = await callTool(h(), "notas", {});
  assertStringIncludes(all, "Redes de Computadores: 7,50");
  assertStringIncludes(all, "Bases de Datos: sin nota");
  assert(all.length <= 1200);
  const one = await callTool(h(), "notas", { asignatura: "redes" });
  assertStringIncludes(one, "Práctica 1: 8,00 / 10");
  assertStringIncludes(one, "Examen parcial: sin nota");
  assertStringIncludes(one, "Total: 7,50");
  assert(one.length <= 1200);
});

test("mcp: avisos recortados, sin HTML y dentro de presupuesto", async () => {
  const text = await callTool(h(), "avisos", {});
  assertStringIncludes(text, "Aviso 1");
  assertNotIncludes(text, "<p>");
  assertNotIncludes(text, "<script>");
  assert(text.length <= 2000, `longitud ${text.length}`);
});

test("mcp: función no habilitada en eGela da un mensaje claro", async () => {
  const m = mcpDeps({}, fakeEgela({ disabled: ["gradereport_overview_get_course_grades"] }));
  const text = await callTool(createMcpHandler(m.deps), "notas", {});
  assertStringIncludes(text, "eGela no permite");
  assertEquals(m.deleted.length, 0);
});

test("mcp: sin vinculación, enlace para conectar y sin llamar a eGela", async () => {
  const m = mcpDeps({ loadToken: async () => null });
  const text = await callTool(createMcpHandler(m.deps), "listar_asignaturas");
  assertStringIncludes(text, `${BASE_URL}/mis-datos`);
  assertEquals(m.egela.calls.length, 0);
});

test("mcp: si eGela rechaza el token, se borra del servidor", async () => {
  const m = mcpDeps({}, fakeEgela({ tokenValid: false }));
  const text = await callTool(createMcpHandler(m.deps), "listar_asignaturas");
  assertStringIncludes(text, "se ha borrado del servidor");
  assertEquals(m.deleted, [USER]);
});

test("mcp: límite de peticiones devuelve 429", async () => {
  const r = await rpc(createMcpHandler(mcpDeps({ allow: async () => false }).deps), GOOD, "tools/list");
  assertEquals(r.status, 429);
});

test("mcp: aviso de caducidad solo en los últimos 5 días", () => {
  const now = Date.now();
  assertEquals(avisoCaducidad(new Date(now + 10 * 864e5), BASE_URL, now), "");
  assertStringIncludes(avisoCaducidad(new Date(now + 3 * 864e5), BASE_URL, now), "en 3 días");
});

test("mcp: el token no aparece en ninguna respuesta", async () => {
  const hh = h();
  const all = [
    await callTool(hh, "listar_asignaturas", { incluir_antiguas: true }),
    await callTool(hh, "ver_contenidos", { asignatura: "10" }),
    await callTool(hh, "novedades", { desde: "2020-01-01" }),
    await callTool(hh, "buscar", { texto: "pdf" }),
    await callTool(hh, "leer_documento", { id: "10:100:0", desde_pagina: 1 }),
    await callTool(hh, "entregas_pendientes", {}),
    await callTool(hh, "notas", { asignatura: "10" }),
    await callTool(hh, "avisos", {}),
  ].join("\n");
  assertNotIncludes(all, TOKEN);
  assertNotIncludes(all, "pluginfile");
});

test("entregas en hora de Madrid, incluidos verano y cambio de fecha", () => {
  assertEquals(fmtDateTime(Date.parse("2026-07-01T22:30Z") / 1000), "2026-07-02 00:30");
  assertEquals(fmtDateTime(Date.parse("2026-01-01T22:30Z") / 1000), "2026-01-01 23:30");
  assertEquals(fmtDateTime(0), "?");
});

test("entregas por nombre parcial sin distinguir tildes ni mayúsculas", async () => {
  const text = await callTool(h(), "entregas_pendientes", { asignatura: " RÉDES " });
  assertStringIncludes(text, "Redes de Computadores");
  assertNotIncludes(text, "Bases de Datos");
  const empty = await callTool(h(), "entregas_pendientes", { asignatura: "Física" });
  assertStringIncludes(empty, "No hay entregas que coincidan");
});
