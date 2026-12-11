import type { APIRoute } from "astro";
import { COOKIE_SESSION, json, oauthDeps, sameOrigin, secureCookies } from "../../lib/server.ts";

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!sameOrigin(request)) return json({ error: "Petición no permitida." }, 403);
  const d = oauthDeps();
  const session = cookies.get(COOKIE_SESSION)?.value;
  const userId = session ? await d.db.verifySession(session) : null;
  if (!userId) return json({ error: "Tu sesión ha caducado. Vuelve a entrar." }, 401);
  const body = (await request.json().catch(() => ({}))) as { accion?: string; confirmacion?: string };
  const salir = () => cookies.delete(COOKIE_SESSION, { path: "/", secure: secureCookies() });

  switch (body.accion) {
    case "desvincular":
      await d.db.deleteLink(userId);
      return json({ ok: true });
    case "borrar":
      if (body.confirmacion?.trim() !== "BORRAR") return json({ error: "Escribe BORRAR para confirmar." }, 400);
      await d.db.deleteUser(userId);
      salir();
      return json({ ok: true });
    case "salir":
      await d.db.revokeToken(session!);
      salir();
      return json({ ok: true });
  }
  return json({ error: "Acción desconocida." }, 400);
};
