// Verificación de los JWT de Supabase Auth.
//
// Dos tipos de credencial, que NO son intercambiables:
// * "oauth": token emitido a un cliente IA (lleva el claim client_id). Solo vale para `mcp`.
// * "web":   sesión de la web propia (sin client_id). Solo vale para `cuenta`.

import { createRemoteJWKSet, jwtVerify } from "./deps.ts";
import type { JWTPayload, JWTVerifyGetKey } from "./deps.ts";
import { supabaseUrl } from "./config.ts";

export type CredentialKind = "oauth" | "web";

export interface Caller {
  userId: string;
  email: string;
  clientId?: string;
}

export class AuthFailure extends Error {
  constructor(message: string, readonly status = 401) {
    super(message);
  }
}

let jwks: JWTVerifyGetKey | undefined;

function defaultKeys(): JWTVerifyGetKey {
  jwks ??= createRemoteJWKSet(new URL(`${supabaseUrl()}/auth/v1/.well-known/jwks.json`));
  return jwks;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function bearer(req: Request): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/.exec(h.trim());
  return m ? m[1] : null;
}

export async function verifyCaller(
  token: string | null,
  kind: CredentialKind,
  opts: { keys?: JWTVerifyGetKey; issuer?: string } = {},
): Promise<Caller> {
  if (!token) throw new AuthFailure("Falta el token de acceso.");
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, opts.keys ?? defaultKeys(), {
      issuer: opts.issuer ?? `${supabaseUrl()}/auth/v1`,
      audience: "authenticated",
      algorithms: ["ES256", "RS256", "EdDSA"], // nunca HS256 (secreto compartido)
      clockTolerance: 30,
    }));
  } catch {
    throw new AuthFailure("Token de acceso no válido o caducado.");
  }
  if (payload.role !== "authenticated") throw new AuthFailure("Rol no permitido.", 403);
  const sub = String(payload.sub ?? "");
  if (!UUID.test(sub)) throw new AuthFailure("Token sin usuario.");

  const clientId = typeof payload.client_id === "string" && payload.client_id ? payload.client_id : undefined;
  if (kind === "oauth" && !clientId) {
    throw new AuthFailure("Este servidor solo acepta tokens emitidos a un cliente OAuth.", 403);
  }
  if (kind === "web" && clientId) {
    throw new AuthFailure("Los tokens de clientes IA no pueden gestionar la cuenta.", 403);
  }
  return { userId: sub, email: String(payload.email ?? ""), clientId };
}
