import type { APIRoute } from "astro";
import { exchangeToken } from "../../lib/oauth.ts";
import { ipAllowed, json, oauthDeps } from "../../lib/server.ts";

const CORS = { "access-control-allow-origin": "*" };

export const OPTIONS: APIRoute = () =>
  new Response(null, { status: 204, headers: { ...CORS, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type" } });

export const POST: APIRoute = async ({ request }) => {
  if (!(await ipAllowed(request, "token"))) return json({ error: "slow_down" }, 429, CORS);
  const ct = request.headers.get("content-type") ?? "";
  let form: URLSearchParams;
  if (ct.includes("application/json")) {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid_request" }, 400, CORS);
    form = new URLSearchParams(Object.entries(body).map(([k, v]) => [k, String(v)]));
  } else {
    form = new URLSearchParams(await request.text());
  }
  const r = await exchangeToken(oauthDeps(), form);
  return json(r.body, r.status, { ...CORS, pragma: "no-cache" });
};
