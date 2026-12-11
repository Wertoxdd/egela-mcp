// Extracción de texto en el propio servidor (PDF por páginas, DOCX, HTML y texto plano).
// Sustituye al extractor aislado de la versión Supabase: aquí no hay límite de 2 s de CPU.

import { getDocumentProxy } from "unpdf";
import { unzipSync } from "fflate";

const CHUNK = 4000;
const TEXT_EXT = new Set([".txt", ".md", ".csv", ".py", ".java", ".c", ".h", ".cpp", ".sql", ".json", ".xml", ".asm"]);


export interface Result {
  total: number;
  pages: { n: number; text: string }[];
  error?: string;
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

/** Tiempo máximo de extracción por llamada (la función de Vercel tiene 60 s). */
export const EXTRACT_DEADLINE_MS = 25_000;

export async function extract(data: Uint8Array, filename: string, from: number, to: number, deadlineMs = EXTRACT_DEADLINE_MS): Promise<Result> {
  const deadline = Date.now() + deadlineMs;
  const name = filename.toLowerCase();
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
  try {
    if (ext === ".pdf") {
      const pdf = await getDocumentProxy(new Uint8Array(data));
      const total = pdf.numPages;
      const sel: { n: number; text: string }[] = [];
      for (let n = from; n <= Math.min(to, total); n++) {
        if (Date.now() > deadline) break; // se devuelve lo extraído hasta ahora
        const page = await pdf.getPage(n);
        const content = await page.getTextContent();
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

export interface PdfIndex {
  total: number;
  entries: { n: number; title: string }[];
}

/** Índice de un PDF: los marcadores si los tiene; si no, la primera línea con texto de cada página. */
export async function pdfIndex(data: Uint8Array): Promise<PdfIndex> {
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const total = pdf.numPages;
  const entries: { n: number; title: string }[] = [];
  const clip = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 80);
  try {
    const outline = (await pdf.getOutline()) ?? [];
    for (const item of outline.slice(0, 60)) {
      let dest = item.dest;
      if (typeof dest === "string") dest = await pdf.getDestination(dest);
      if (!Array.isArray(dest) || !dest[0]) continue;
      const n = (await pdf.getPageIndex(dest[0])) + 1;
      entries.push({ n, title: clip(item.title) });
    }
  } catch {
    entries.length = 0;
  }
  if (!entries.length) {
    for (let n = 1; n <= Math.min(total, 60); n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const first = content.items.map((it: any) => ("str" in it ? it.str : "")).find((s: string) => s.trim().length > 2);
      if (first) entries.push({ n, title: clip(first) });
      page.cleanup();
    }
  }
  await pdf.cleanup();
  return { total, entries };
}
