import type { APIRoute } from "astro";
import { exchangeToken } from "../../lib/oauth.ts";
import { ipAllowed, json, oauthDeps } from "../../lib/server.ts";

const CORS = { "access-control-allow-origin": "*" };

export const OPTIONS: APIRoute = () =>
  new Response(null, { status: 204, headers: { ...CORS, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type" } });

export const POST: APIRoute = async ({ request }) => {
  if (!(await ipAllowed(request, "token"))) return json({ error: "slow_down" }, 429, CORS);
  const ct = request.headers.get("content-type") ?? "";
  const form = ct.includes("application/json")
    ? new URLSearchParams(Object.entries((await request.json().catch(() => ({}))) as Record<string, string>))
    : new URLSearchParams(await request.text());
  const r = await exchangeToken(oauthDeps(), form);
  return json(r.body, r.status, { ...CORS, pragma: "no-cache" });
};
