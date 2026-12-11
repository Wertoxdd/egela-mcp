import type { APIRoute } from "astro";
import { completeAuthorization } from "../../lib/oauth.ts";
import { COOKIE_TX, ipAllowed, json, oauthDeps, sameOrigin, secureCookies } from "../../lib/server.ts";

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!sameOrigin(request)) return json({ error: "Petición no permitida." }, 403);
  if (!(await ipAllowed(request, "autorizar"))) return json({ error: "Demasiados intentos. Espera un minuto." }, 429);
  const body = (await request.json().catch(() => ({}))) as { token?: unknown; transaction?: unknown };
  const nonce = cookies.get(COOKIE_TX)?.value ?? "";
  const r = await completeAuthorization(oauthDeps(), String(body.transaction ?? ""), nonce, String(body.token ?? ""));
  if ("error" in r) return json({ error: r.error }, 400);
  cookies.delete(COOKIE_TX, { path: "/api/autorizar", secure: secureCookies() });
  return json({ redirect: r.redirect });
};
