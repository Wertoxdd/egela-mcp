import { expect, test } from "vitest";
import { calcular, planificar } from "../src/lib/estudio.ts";
import { detectar } from "../src/lib/plazos.ts";
import { callTool, createMcpHandler, mcpDeps } from "./mcp_helpers.ts";

test("prioriza plazo y dificultad y avisa si faltan minutos", () => {
  const objetivos = [1, 4, 5].map((d, i) => ({
    tarea: "t" + d,
    fecha: "2026-12-" + (i === 2 ? "14" : "13"),
    minutos: 45,
    dificultad: d,
  }));
  const r = planificar("2026-12-12", objetivos, 60);
  expect(r.bloques.map((x) => x.tarea)).toEqual(["t4", "t1", "t5"]);
  expect(r.sinTiempo).toEqual([{ tarea: "t1", falta: 30 }]);
});
test("ponderación, cero real, redondeo hacia arriba y objetivo imposible", () => {
  expect(calcular([{ nota: 0, peso: 40 }, { peso: 60 }], 5).mediaNecesaria).toBe(8.34);
  expect(calcular([{ nota: 0, peso: 80 }, { peso: 20 }], 5).estado).toBe("no alcanzable");
  expect(calcular([{ nota: 5, peso: 100 }], 5).mediaNecesaria).toBeNull();
  expect(() => calcular([{ peso: 95 }], 5)).toThrow();
});
test("MCP expone cálculo y planificación", async () => {
  const h = createMcpHandler(mcpDeps().deps);
  expect(
    JSON.parse(await callTool(h, "calcular_nota", { componentes: [{ nota: 8, peso: 50 }, { peso: 50 }] }))
      .mediaNecesaria,
  ).toBe(2);
  expect(
    JSON.parse(
      await callTool(h, "plan_estudio", {
        minutosDia: 60,
        objetivos: [{ tarea: "Seminario", fecha: "2026-07-01", minutos: 90, dificultad: 4 }],
      }),
    ).bloques,
  ).toHaveLength(2);
});
test("examen y presentación con formatos distintos", () => {
  expect(
    detectar("Examen el 18 de diciembre. Presentación el 07/01/2027.", "2026-12-12", "2027-01-15").map(
      (h) => h.kind,
    ),
  ).toEqual(["Examen", "Presentación"]);
});
