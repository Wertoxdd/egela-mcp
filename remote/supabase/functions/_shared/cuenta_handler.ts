// Edge Function `cuenta`: vincular, consultar, desvincular y borrar la cuenta.
// Solo acepta sesiones de la web propia (nunca tokens de clientes IA).
//
// GET    /cuenta            -> estado de la vinculación
// POST   /cuenta/vincular   -> { token }  valida contra eGela y guarda cifrado
// DELETE /cuenta/vinculo    -> borra el token del servidor
// DELETE /cuenta            -> borra la cuenta entera (usuario de Auth incluido)

import { AuthFailure, type Caller } from "./auth.ts";
import { EGELA_URL } from "./config.ts";
import { EgelaAuthError, EgelaClient, EgelaError } from "./egela.ts";
import type { LinkInfo } from "./db.ts";
import { safeMessage } from "./redact.ts";

export type IdentityCheck = "estricto" | "desactivado";

export interface CuentaDeps {
  verify(req: Request): Promise<Caller>;
  allowLink(userId: string): Promise<boolean>;
  getLink(userId: string): Promise<LinkInfo | null>;
  saveLink(userId: string, token: string, moodleUserid: number, fullname: string): Promise<void>;
  deleteLink(userId: string): Promise<boolean>;
  deleteAccount(userId: string): Promise<void>;
  isAlreadyLinked(err: unknown): boolean;
  webOrigin: string; // https://tu-web.netlify.app
  identityCheck: IdentityCheck;
  fetchImpl?: typeof fetch;
}

const MAX_BODY = 2048;

export function sameIdentity(email: string, moodleUsername: string): boolean {
  const local = email.toLowerCase().split("@")[0] ?? "";
  return Boolean(local) && local === moodleUsername.toLowerCase().trim();
}

export function createCuentaHandler(d: CuentaDeps): (req: Request) => Promise<Response> {
  const cors = {
    "access-control-allow-origin": d.webOrigin,
    "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
    "access-control-allow-headers": "authorization, content-type, apikey, x-client-info",
    "access-control-max-age": "600",
    vary: "Origin",
  };
  const base = {
    ...cors,
    "content-type": "application/json",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: base });

  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get("origin");
    if (req.method === "OPTIONS") {
      return origin === d.webOrigin ? new Response(null, { status: 204, headers: cors }) : new Response(null, { status: 403 });
    }
    // Las peticiones del navegador solo se aceptan desde la web propia.
    if (origin !== null && origin !== d.webOrigin) return json({ error: "Origen no permitido." }, 403);

    let caller: Caller;
    try {
      caller = await d.verify(req);
    } catch (err) {
      return json({ error: (err as Error).message }, err instanceof AuthFailure ? err.status : 401);
    }

    const path = new URL(req.url).pathname.replace(/\/+$/, "");
    const route = path.endsWith("/vincular") ? "vincular" : path.endsWith("/vinculo") ? "vinculo" : "raiz";

    try {
      if (req.method === "GET" && route === "raiz") {
        const link = await d.getLink(caller.userId);
        return json({
          email: caller.email,
          vinculado: Boolean(link),
          nombre: link?.moodleFullname ?? null,
          vinculado_desde: link?.createdAt ?? null,
          caduca: link?.expiresAt ?? null,
        });
      }

      if (req.method === "POST" && route === "vincular") {
        if (!(await d.allowLink(caller.userId))) return json({ error: "Demasiados intentos. Espera una hora." }, 429);
        const raw = await req.text();
        if (raw.length > MAX_BODY) return json({ error: "Petición demasiado grande." }, 413);
        let token = "";
        try {
          token = String(JSON.parse(raw).token ?? "").trim();
        } catch {
          return json({ error: "Formato no válido." }, 400);
        }
        if (!/^[A-Za-z0-9]{16,128}$/.test(token)) {
          return json({ error: "Eso no parece un token de eGela (32 letras y números)." }, 400);
        }

        const client = new EgelaClient(token, d.fetchImpl);
        let info;
        try {
          info = await client.siteInfo();
        } catch (err) {
          if (err instanceof EgelaAuthError) return json({ error: "eGela no acepta ese token." }, 400);
          if (err instanceof EgelaError) return json({ error: safeMessage(err, token) }, 502);
          throw err;
        }
        const siteurl = String(info.siteurl ?? "").replace(/\/+$/, "");
        if (siteurl !== EGELA_URL) return json({ error: "El token no es de eGela." }, 400);
        const moodleUserid = Number(info.userid);
        if (!Number.isInteger(moodleUserid) || moodleUserid <= 0) return json({ error: "Respuesta de eGela inesperada." }, 502);

        if (d.identityCheck === "estricto" && !sameIdentity(caller.email, String(info.username ?? ""))) {
          return json({ error: "Ese token no pertenece al correo con el que has iniciado sesión." }, 403);
        }

        try {
          await d.saveLink(caller.userId, token, moodleUserid, String(info.fullname ?? ""));
        } catch (err) {
          if (d.isAlreadyLinked(err)) {
            return json({ error: "Esa cuenta de eGela ya está vinculada a otro usuario de este servicio." }, 409);
          }
          throw err;
        }
        return json({ ok: true, nombre: info.fullname ?? null });
      }

      if (req.method === "DELETE" && route === "vinculo") {
        return json({ ok: true, borrado: await d.deleteLink(caller.userId) });
      }

      if (req.method === "DELETE" && route === "raiz") {
        await d.deleteAccount(caller.userId);
        return json({ ok: true });
      }

      return json({ error: "Ruta no encontrada." }, 404);
    } catch (err) {
      console.error("egela-mcp cuenta: error inesperado:", safeMessage(err));
      return json({ error: "Error inesperado. Inténtalo de nuevo." }, 500);
    }
  };
}
