import type { APIRoute } from "astro";
import { startSession } from "../../lib/oauth.ts";
import { COOKIE_SESSION, ipAllowed, json, oauthDeps, sameOrigin, secureCookies } from "../../lib/server.ts";
import { TTL } from "../../lib/config.ts";

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!sameOrigin(request)) return json({ error: "Petición no permitida." }, 403);
  if (!(await ipAllowed(request, "entrar"))) return json({ error: "Demasiados intentos. Espera un minuto." }, 429);
  const body = (await request.json().catch(() => ({}))) as { token?: unknown };
  const r = await startSession(oauthDeps(), String(body.token ?? ""));
  if (typeof r !== "string") return json({ error: r.error }, 400);
  cookies.set(COOKIE_SESSION, r, { httpOnly: true, secure: secureCookies(), sameSite: "strict", path: "/", maxAge: TTL.sessionSeconds });
  return json({ redirect: "/mis-datos" });
};
