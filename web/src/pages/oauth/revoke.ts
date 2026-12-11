import type { APIRoute } from "astro";
import { ipAllowed, oauthDeps } from "../../lib/server.ts";

export const POST: APIRoute = async ({ request }) => {
  if (await ipAllowed(request, "revoke")) {
    const token = new URLSearchParams(await request.text()).get("token");
    if (token) await oauthDeps().db.revokeToken(token);
  }
  return new Response(null, { status: 200, headers: { "access-control-allow-origin": "*", "cache-control": "no-store" } });
};
