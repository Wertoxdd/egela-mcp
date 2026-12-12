import { test, expect } from "vitest";
import { detectar } from "../src/lib/plazos.ts";
import { EgelaClient } from "../src/lib/egela.ts";
import { TOKEN } from "./fake_egela.ts";
import { callTool, createMcpHandler, mcpDeps } from "./mcp_helpers.ts";

const scan = (s: string) => detectar(s, "2026-12-12", "2027-01-15");
const ejemplo =
  "Solicitar cambio de fecha antes del 1 de diciembre. Para la entrega del trabajo escrito, se establece como fecha límite el 18 de\ndiciembre.";

test("una fecha sin hora no implica medianoche ni estado de entrega", () => {
  expect(scan(ejemplo)).toMatchObject([{ date: "2026-12-18", time: "", inferred: true }]);
});
test.each([
  ["Entrega el 18/12/2026 a las 23:55", "2026-12-18", "23:55"],
  ["Entregar antes del 4 de enero", "2027-01-04", ""],
  ["Entrega 2026-12-19", "2026-12-19", ""],
  ["Lana entregatzeko epea abenduaren 18an", "2026-12-18", ""],
])("%s", (s, date, time) => expect(scan(s)).toMatchObject([{ date, time }]));
test.each([
  "Clase 18 de diciembre",
  "Entrega el 31/12/25",
  "Entrega el 32/12",
  "Entrega el 11 de diciembre",
  "Entrega 18 de diciembre aplazada al 20 de diciembre",
  "Solicitar cambio de fecha de entrega el 15 de diciembre",
  "No hay entrega el 19 de diciembre",
])("evita falso positivo: %s", (s) => expect(scan(s)).toEqual([]));

const now = () => Date.parse("2026-12-12T10:00Z");
test("un aviso duplicado cuenta una vez y un PDF fallido no oculta los demás resultados", async () => {
  const m = mcpDeps({
    now,
    extractor: async () => {
      throw new Error("fallo privado");
    },
  });
  const impl = m.deps.fetchImpl!;
  m.deps.fetchImpl = async (url, opts) => {
    if (String(opts?.body).includes("mod_forum_get_forum_discussions")) {
      const item = { subject: "Proyecto", message: "<p>Entrega el 18/12/2026 a las 12:45 token=oculto</p>" };
      return Response.json({ discussions: [item, item] });
    }
    return impl(url, opts);
  };
  const text = await callTool(createMcpHandler(m.deps), "entregas_pendientes", {
    ampliar: true,
    asignatura: "Redes",
  });
  expect(text.match(/Aviso · Proyecto/g)).toHaveLength(1);
  expect(text).toContain("2026-12-18 12:45");
  expect(text).toContain("práctica 1");
  expect(text).toContain("cobertura parcial");
  expect(text).not.toMatch(/oculto|fallo privado/);
});
test("la revisión adicional transmite su límite de tiempo a Moodle", async () => {
  const c = new EgelaClient(TOKEN, async (_url, opts) => {
    opts?.signal?.throwIfAborted();
    return Response.json({});
  }).conLimite(1);
  await new Promise((resolve) => setTimeout(resolve, 15));
  await expect(c.siteInfo()).rejects.toThrow();
});
test("MCP conserva el plazo con fuente y página incluso con calendario vacío", async () => {
  const m = mcpDeps({ now, extractor: async () => ({ total: 1, pages: [{ n: 1, text: ejemplo }] }) });
  const impl = m.deps.fetchImpl!;
  m.deps.fetchImpl = async (url, opts) => {
    const r = await impl(url, opts);
    if (String(opts?.body).includes("core_calendar_get_action_events")) return Response.json({ events: [] });
    return r;
  };
  const out = await callTool(createMcpHandler(m.deps), "entregas_pendientes", {
    dias: 7,
    ampliar: true,
    asignatura: "Redes",
  });
  expect(out).toContain("No hay entregas que coincidan");
  expect(out).toContain("2026-12-18 (hora sin confirmar)");
  expect(out).toContain("guia.pdf · p. 1 · id 10:");
  expect(out).toContain("estado de entrega desconocido");
  expect(out).not.toContain("pluginfile");
});
test("el modo rápido no lee documentos ni avisos", async () => {
  const m = mcpDeps();
  const out = await callTool(createMcpHandler(m.deps), "entregas_pendientes", {});
  expect(out).toContain("Calendario");
  expect(out).not.toContain("Revisión limitada");
  expect(m.extracted).toBe(0);
  expect(m.egela.calls).toHaveLength(1);
});
test("respeta la cuota de documentos y conserva el calendario", async () => {
  const m = mcpDeps({ allowHeavy: async () => false });
  const out = await callTool(createMcpHandler(m.deps), "entregas_pendientes", { ampliar: true });
  expect(out).toContain("cobertura parcial");
  expect(out).toContain("práctica 1");
  expect(m.extracted).toBe(0);
});

test("varias líneas, cancelación y salto de año", () => {
  expect(
    scan("Examen el 19 de diciembre\nEntrega el 2 de enero\nPresentación cancelada el 3 de enero").map(
      (h) => h.date,
    ),
  ).toEqual(["2026-12-19", "2027-01-02"]);
});
test.each([
  "Examen cancelado el 23 de diciembre",
  "Examen 2026-12-32",
  "Entrega en https://campus.example/18/12/2026",
  "Entrega aplazada al 23 de diciembre",
])("descarta fechas no utilizables: %s", (s) => expect(scan(s)).toEqual([]));
test("la búsqueda opcional respeta el intervalo horario y no inventa horas", async () => {
  const m = mcpDeps({
    now,
    extractor: async () => ({
      total: 1,
      pages: [{ n: 1, text: "Entrega 12/12 a las 08:00. Examen el 13/12. Presentación 14/12 a las 20:00." }],
    }),
  });
  const out = await callTool(createMcpHandler(m.deps), "entregas_pendientes", { dias: 2, ampliar: true });
  expect(out).toContain("2026-12-13 (hora sin confirmar)");
  expect(out).not.toContain("2026-12-12 08:00");
  expect(out).not.toContain("2026-12-14 20:00");
});
