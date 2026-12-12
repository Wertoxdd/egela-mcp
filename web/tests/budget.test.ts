import { test } from "vitest";
import { readFileSync } from "node:fs";
import { assert } from "./assert.ts";
import { callTool, createMcpHandler, GOOD, mcpDeps, rpc } from "./mcp_helpers.ts";

const base = JSON.parse(readFileSync(new URL("./budget.baseline.json", import.meta.url), "utf8"));

test("presupuesto: ocho herramientas originales ≤ referencia × 1,3 y dos nuevas ≤ 1800 caracteres", async () => {
  const tools = (await (await rpc(createMcpHandler(mcpDeps().deps), GOOD, "tools/list")).json()).result.tools;
  const nuevas = (t:{name:string}) => ["plan_estudio","calcular_nota"].includes(t.name);
  assert(JSON.stringify(tools.filter(nuevas)).length <= 1800, "presupuesto de las dos herramientas de estudio");
  const size = JSON.stringify(tools.filter((t:{name:string}) => !nuevas(t))).length;
  assert(size <= base.definitions * 1.3, `definiciones ${size} > ${Math.floor(base.definitions * 1.3)}`);
});

test("presupuesto: las herramientas antiguas no crecen", async () => {
  const h = createMcpHandler(mcpDeps().deps);
  const calls: Record<string, unknown> = {
    listar_asignaturas: {}, ver_contenidos: { asignatura: "Redes" }, novedades: { desde: "2020-01-01" }, buscar: { texto: "tema" },
  };
  for (const [name, args] of Object.entries(calls)) {
    const n = (await callTool(h, name, args)).length;
    assert(n <= base.outputs[name], `${name}: ${n} > ${base.outputs[name]}`);
  }
});
