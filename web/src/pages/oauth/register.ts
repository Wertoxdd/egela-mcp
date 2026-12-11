import type { APIRoute } from "astro";
import { registerClient } from "../../lib/oauth.ts";
import { ipAllowed, json, oauthDeps } from "../../lib/server.ts";
import { LIMITS } from "../../lib/config.ts";

const CORS = { "access-control-allow-origin": "*" };

export const OPTIONS: APIRoute = () =>
  new Response(null, { status: 204, headers: { ...CORS, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type" } });

export const POST: APIRoute = async ({ request }) => {
  if (!(await ipAllowed(request, "register", LIMITS.registerPerHourPerIp, 3600))) return json({ error: "slow_down" }, 429, CORS);
  if (!(await oauthDeps().db.rateHit("register:global", LIMITS.registerGlobalPerHour, 3600))) return json({ error: "slow_down" }, 429, CORS);
  const body = await request.json().catch(() => null);
  const r = await registerClient(oauthDeps(), body);
  return json(r.body, r.status, CORS);
};
