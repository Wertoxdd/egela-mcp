// Piezas compartidas por las rutas de Astro (solo servidor).

import { baseUrl, env, LIMITS } from "./config.ts";
import { keyringFromEnv, openToken } from "./crypto.ts";
import { db } from "./db.ts";
import { clientIpKey } from "./net.ts";
import type { OAuthDeps } from "./oauth.ts";

let deps: OAuthDeps | null = null;

export function oauthDeps(): OAuthDeps {
  if (!deps) {
    const transactionSecret = env("TRANSACTION_SECRET");
    if (transactionSecret.length < 32) throw new Error("TRANSACTION_SECRET es demasiado corto (mínimo 32 caracteres)");
    deps = { db: db(), baseUrl: baseUrl(), transactionSecret, ring: keyringFromEnv() };
  }
  return deps;
}

export async function loadEgelaToken(userId: string): Promise<{ token: string; expiresAt: Date } | null> {
  const d = oauthDeps();
  const link = await d.db.loadLink(userId);
  if (!link) return null;
  try {
    return { token: await openToken(d.ring, userId, link.sealed), expiresAt: link.expiresAt };
  } catch {
    await d.db.deleteLink(userId);
    return null;
  }
}

/** IP del cliente según Vercel (x-real-ip la pone la plataforma). */
export function clientIp(req: Request): string {
  const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "desconocida";
  return clientIpKey(ip);
}

export async function ipAllowed(req: Request, bucket: string, limit = LIMITS.authPerMinutePerIp, windowSec = 60): Promise<boolean> {
  return oauthDeps().db.rateHit(`${bucket}:${clientIp(req)}`, limit, windowSec);
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });
}

/** Peticiones de nuestras propias páginas: el navegador manda Origin en los POST. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  return origin !== null && origin === new URL(baseUrl()).origin;
}

export const COOKIE_TX = "egela_tx";
export const COOKIE_SESSION = "egela_sesion";
export const secureCookies = () => baseUrl().startsWith("https://");
