// Llamada al proyecto extractor (sin secretos de este proyecto).
// Solo se le envían los bytes del documento: ni el token, ni la clave, ni el usuario.

import { env, extractorUrl } from "./config.ts";
import { hmacSha256, sha256Hex, toHex } from "./crypto.ts";

export interface ExtractResult {
  total: number;
  pages: { n: number; text: string }[];
  error?: string;
}

export function signingString(ts: string, bodyHash: string, filename: string, from: number, to: number): string {
  return [ts, bodyHash, encodeURIComponent(filename), from, to].join("\n");
}

export async function extractRemote(
  data: Uint8Array,
  filename: string,
  from: number,
  to: number,
  fetchImpl: typeof fetch = fetch,
): Promise<ExtractResult> {
  const ts = String(Math.floor(Date.now() / 1000));
  const bodyHash = await sha256Hex(data);
  const sig = toHex(
    await hmacSha256(env("EXTRACTOR_SECRET"), new TextEncoder().encode(signingString(ts, bodyHash, filename, from, to))),
  );
  const resp = await fetchImpl(extractorUrl(), {
    method: "POST",
    body: new Uint8Array(data),
    redirect: "error",
    headers: {
      "content-type": "application/octet-stream",
      "x-egela-ts": ts,
      "x-egela-filename": encodeURIComponent(filename),
      "x-egela-from": String(from),
      "x-egela-to": String(to),
      "x-egela-signature": sig,
    },
    signal: AbortSignal.timeout(120_000),
  });
  if (resp.status === 546 || resp.status === 504) {
    return { total: 0, pages: [], error: "cpu" };
  }
  if (!resp.ok) {
    await resp.body?.cancel();
    return { total: 0, pages: [], error: `extractor:${resp.status}` };
  }
  return await resp.json();
}
