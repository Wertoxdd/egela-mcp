// Extractor de texto. Vive en un proyecto Supabase APARTE, sin ningún secreto salvo
// EXTRACTOR_SECRET (que solo sirve para pedir extracciones). No recibe tokens de eGela,
// ni claves de cifrado, ni datos de usuarios: solo bytes de un documento.

import { getDocumentProxy } from "npm:unpdf@2.2.1";
import { unzipSync } from "npm:fflate@0.8.2";

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_PAGES = 10;
const MAX_SKEW_S = 120;
const CHUNK = 4000;
const TEXT_EXT = new Set([".txt", ".md", ".csv", ".py", ".java", ".c", ".h", ".cpp", ".sql", ".json", ".xml", ".asm"]);

const enc = new TextEncoder();

export interface Result {
  total: number;
  pages: { n: number; text: string }[];
  error?: string;
}

async function hmacHex(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(data)));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function chunks(text: string): string[] {
  const t = text.trim();
  if (!t) return [];
  const out: string[] = [];
  for (let i = 0; i < t.length; i += CHUNK) out.push(t.slice(i, i + CHUNK));
  return out;
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/tr|p|div|h[1-6]|tr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const MAX_XML_BYTES = 50 * 1024 * 1024;

/** Texto de un DOCX: descomprime solo word/document.xml (con límite, contra bombas zip) y lee los <w:t>. */
export function docxToText(data: Uint8Array): string {
  const files = unzipSync(data, {
    filter: (f) => {
      if (f.name !== "word/document.xml") return false;
      if (f.originalSize > MAX_XML_BYTES) throw new Error("document.xml demasiado grande");
      return true;
    },
  });
  const xml = files["word/document.xml"];
  if (!xml) throw new Error("no es un DOCX");
  return new TextDecoder()
    .decode(xml)
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<w:br\/>|<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n");
}

function pick(pages: string[], from: number, to: number): Result {
  const total = pages.length;
  const sel: { n: number; text: string }[] = [];
  for (let n = from; n <= Math.min(to, total); n++) sel.push({ n, text: pages[n - 1] });
  return { total, pages: sel };
}

export async function extract(data: Uint8Array, filename: string, from: number, to: number): Promise<Result> {
  const name = filename.toLowerCase();
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
  try {
    if (ext === ".pdf") {
      const pdf = await getDocumentProxy(new Uint8Array(data));
      const total = pdf.numPages;
      const sel: { n: number; text: string }[] = [];
      for (let n = from; n <= Math.min(to, total); n++) {
        const page = await pdf.getPage(n);
        const content = await page.getTextContent();
        // deno-lint-ignore no-explicit-any
        const text = content.items.map((it: any) => ("str" in it ? it.str + (it.hasEOL ? "\n" : "") : "")).join("");
        sel.push({ n, text: text.replace(/[ \t]+/g, " ").trim() });
        page.cleanup();
      }
      await pdf.cleanup();
      return { total, pages: sel };
    }
    if (ext === ".docx") return pick(chunks(docxToText(data)), from, to);
    if (ext === ".html" || ext === ".htm") return pick(chunks(htmlToText(new TextDecoder().decode(data))), from, to);
    if (TEXT_EXT.has(ext)) return pick(chunks(new TextDecoder().decode(data)), from, to);
    return { total: 0, pages: [], error: `formato no soportado (${ext || "sin extensión"})` };
  } catch (err) {
    const msg = String((err as Error)?.message ?? err);
    if (/password/i.test(msg)) return { total: 0, pages: [], error: "el PDF está protegido con contraseña" };
    return { total: 0, pages: [], error: "el archivo parece dañado" };
  }
}

export function createExtractHandler(secret: string, now: () => number = () => Date.now()) {
  return async (req: Request): Promise<Response> => {
    const json = (b: unknown, status = 200) =>
      new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    if (req.method !== "POST") return json({ error: "method" }, 405);

    const ts = req.headers.get("x-egela-ts") ?? "";
    const fnameEnc = req.headers.get("x-egela-filename") ?? "";
    const from = Number(req.headers.get("x-egela-from"));
    const to = Number(req.headers.get("x-egela-to"));
    const sig = req.headers.get("x-egela-signature") ?? "";
    if (!/^\d{10}$/.test(ts) || Math.abs(now() / 1000 - Number(ts)) > MAX_SKEW_S) return json({ error: "auth" }, 401);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to - from >= MAX_PAGES) {
      return json({ error: "rango" }, 400);
    }
    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > MAX_BYTES) return json({ error: "tamano" }, 413);
    const data = new Uint8Array(await req.arrayBuffer());
    if (data.length > MAX_BYTES) return json({ error: "tamano" }, 413);

    const expected = await hmacHex(secret, [ts, await sha256Hex(data), fnameEnc, from, to].join("\n"));
    if (!safeEqual(expected, sig)) return json({ error: "auth" }, 401);

    let filename: string;
    try {
      filename = decodeURIComponent(fnameEnc);
    } catch {
      return json({ error: "nombre" }, 400);
    }
    return json(await extract(data, filename, from, to));
  };
}
