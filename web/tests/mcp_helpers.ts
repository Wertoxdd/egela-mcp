import { createMcpHandler, type McpDeps } from "../src/lib/mcp.ts";
import type { Result as ExtractResult } from "../src/lib/extract.ts";
import { fakeEgela, TOKEN } from "./fake_egela.ts";

export const BASE_URL = "https://egela-mcp.vercel.app";
export const USER = "11111111-1111-4111-8111-111111111111";
export const GOOD = "acceso-valido";

export function mcpDeps(over: Partial<McpDeps> = {}, egela = fakeEgela()) {
  const state = { deleted: [] as string[], extracted: 0 };
  const extractor = async (_d: Uint8Array, _f: string, from: number, to: number): Promise<ExtractResult> => {
    state.extracted++;
    const pages = [];
    for (let n = from; n <= Math.min(to, 12); n++) pages.push({ n, text: n === 7 ? "aquí se explica el protocolo TCP" : `texto de la página ${n}` });
    return { total: 12, pages };
  };
  const deps: McpDeps = {
    verify: async (req) => {
      if (req.headers.get("authorization") !== `Bearer ${GOOD}`) throw new Error("token no válido");
      return { userId: USER };
    },
    allow: async () => true,
    loadToken: async () => ({ token: TOKEN, expiresAt: new Date(Date.now() + 20 * 86_400_000) }),
    deleteLink: async (u) => void state.deleted.push(u),
    extractor,
    indexer: async () => ({ total: 12, entries: [{ n: 1, title: "Introducción" }, { n: 7, title: "TCP" }] }),
    fetchImpl: egela.impl,
    baseUrl: BASE_URL,
    now: () => 1_780_000_000_000,
    ...over,
  };
  return Object.assign(state, { deps, egela });
}

export async function rpc(h: (r: Request) => Promise<Response>, token: string | null, method: string, params: unknown = {}) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": "2025-06-18",
  };
  if (token) headers.authorization = `Bearer ${token}`;
  return await h(new Request(`${BASE_URL}/mcp`, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }));
}

export async function callTool(h: (r: Request) => Promise<Response>, name: string, args: unknown = {}) {
  const r = await rpc(h, GOOD, "tools/call", { name, arguments: args });
  const body = await r.json();
  return (body.result?.content?.[0]?.text ?? JSON.stringify(body)) as string;
}

export { createMcpHandler };
