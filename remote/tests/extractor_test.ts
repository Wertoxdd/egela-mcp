import { assert, assertEquals, assertStringIncludes } from "./assert.ts";
import { createExtractHandler, extract } from "../extractor/supabase/functions/extract/handler.ts";
import { extractRemote } from "../supabase/functions/_shared/extract_client.ts";

const SECRET = "s".repeat(40);
const pdf = await Deno.readFile(new URL("./fixtures/doce.pdf", import.meta.url));
const docx = await Deno.readFile(new URL("./fixtures/prueba.docx", import.meta.url));

/** fetch que enruta al handler del extractor en memoria. */
function viaHandler(handler: (r: Request) => Promise<Response>): typeof fetch {
  return (input, init) => handler(new Request(String(input), init));
}

Deno.test("extractor: PDF por páginas, solo el rango pedido", async () => {
  const r = await extract(pdf, "doce.pdf", 3, 5);
  assertEquals(r.total, 12);
  assertEquals(r.pages.map((p) => p.n), [3, 4, 5]);
  assertStringIncludes(r.pages[0].text, "Pagina numero 3");
});

Deno.test("extractor: DOCX, HTML y texto", async () => {
  assertStringIncludes((await extract(docx, "x.docx", 1, 1)).pages[0].text, "Hola desde un DOCX");
  const html = new TextEncoder().encode("<h1>Normas</h1><ul><li>Bata</li></ul><script>x()</script>");
  const h = (await extract(html, "index.html", 1, 1)).pages[0].text;
  assertStringIncludes(h, "- Bata");
  assert(!h.includes("x()"));
  assertEquals((await extract(new TextEncoder().encode("hola"), "a.txt", 1, 1)).pages[0].text, "hola");
});

Deno.test("extractor: formato no soportado y archivo dañado", async () => {
  assertStringIncludes((await extract(new Uint8Array([1, 2]), "v.mp4", 1, 1)).error ?? "", "no soportado");
  assertStringIncludes((await extract(new TextEncoder().encode("%PDF-1.4 roto"), "r.pdf", 1, 1)).error ?? "", "dañado");
});

Deno.test("extractor: extremo a extremo con firma válida", async () => {
  Deno.env.set("EXTRACTOR_SECRET", SECRET);
  Deno.env.set("EXTRACTOR_URL", "https://extractor.example/functions/v1/extract");
  const r = await extractRemote(pdf, "doce á.pdf", 1, 10, viaHandler(createExtractHandler(SECRET)));
  assertEquals(r.total, 12);
  assertEquals(r.pages.length, 10);
});

async function signedRequest(over: Record<string, string> = {}, body: Uint8Array = pdf) {
  // Construye una petición firmada capturando la que genera el cliente.
  let captured: Request | undefined;
  Deno.env.set("EXTRACTOR_SECRET", SECRET);
  Deno.env.set("EXTRACTOR_URL", "https://extractor.example/x");
  await extractRemote(body, "doce.pdf", 1, 2, (i, init) => {
    captured = new Request(String(i), init);
    return Promise.resolve(Response.json({ total: 0, pages: [] }));
  });
  const headers = new Headers(captured!.headers);
  for (const [k, v] of Object.entries(over)) headers.set(k, v);
  return new Request(captured!.url, { method: "POST", headers, body: new Uint8Array(body) });
}

Deno.test("extractor: rechaza firma incorrecta, secreto ajeno y cuerpo cambiado", async () => {
  const h = createExtractHandler(SECRET);
  assertEquals((await h(await signedRequest({ "x-egela-signature": "0".repeat(64) }))).status, 401);
  assertEquals((await createExtractHandler("otro".repeat(10))(await signedRequest())).status, 401);
  const req = await signedRequest();
  const tampered = new Request(req.url, { method: "POST", headers: req.headers, body: new TextEncoder().encode("otro contenido") });
  assertEquals((await h(tampered)).status, 401);
  assertEquals((await h(await signedRequest({ "x-egela-to": "3" }))).status, 401);
});

Deno.test("extractor: rechaza peticiones antiguas (reenvío) y rangos grandes", async () => {
  const req = await signedRequest();
  const future = createExtractHandler(SECRET, () => Date.now() + 10 * 60_000);
  assertEquals((await future(req)).status, 401);
  const h = createExtractHandler(SECRET);
  assertEquals((await h(await signedRequest({ "x-egela-from": "1", "x-egela-to": "50" }))).status, 400);
});
