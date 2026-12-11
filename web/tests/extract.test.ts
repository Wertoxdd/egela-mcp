import { assert, assertEquals, assertStringIncludes } from "./assert.ts";
import { extract } from "../src/lib/extract.ts";
import { readFileSync } from "node:fs";
import { test } from "vitest";

const pdf = new Uint8Array(readFileSync(new URL("./fixtures/doce.pdf", import.meta.url)));
const docx = new Uint8Array(readFileSync(new URL("./fixtures/prueba.docx", import.meta.url)));


test("extractor: PDF por páginas, solo el rango pedido", async () => {
  const r = await extract(pdf, "doce.pdf", 3, 5);
  assertEquals(r.total, 12);
  assertEquals(r.pages.map((p) => p.n), [3, 4, 5]);
  assertStringIncludes(r.pages[0].text, "Pagina numero 3");
});

test("extractor: DOCX, HTML y texto", async () => {
  assertStringIncludes((await extract(docx, "x.docx", 1, 1)).pages[0].text, "Hola desde un DOCX");
  const html = new TextEncoder().encode("<h1>Normas</h1><ul><li>Bata</li></ul><script>x()</script>");
  const h = (await extract(html, "index.html", 1, 1)).pages[0].text;
  assertStringIncludes(h, "- Bata");
  assert(!h.includes("x()"));
  assertEquals((await extract(new TextEncoder().encode("hola"), "a.txt", 1, 1)).pages[0].text, "hola");
});

test("extractor: formato no soportado y archivo dañado", async () => {
  assertStringIncludes((await extract(new Uint8Array([1, 2]), "v.mp4", 1, 1)).error ?? "", "no soportado");
  assertStringIncludes((await extract(new TextEncoder().encode("%PDF-1.4 roto"), "r.pdf", 1, 1)).error ?? "", "dañado");
});


test("extractor: índice de un PDF largo", async () => {
  const { pdfIndex } = await import("../src/lib/extract.ts");
  const r = await pdfIndex(pdf);
  assertEquals(r.total, 12);
  assert(r.entries.length >= 1 && r.entries.length <= 12);
  assert(r.entries.every((e) => e.n >= 1 && e.n <= 12 && e.title.length <= 80));
});
