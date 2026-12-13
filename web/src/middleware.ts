import { defineMiddleware } from "astro:middleware";

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "connect-src 'self' https://egela.ehu.eus",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

export const onRequest = defineMiddleware(async (_ctx, next) => {
  const res = await next();
  const h = res.headers;
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "no-referrer");
  h.set("x-frame-options", "DENY");
  h.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  h.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=()");
  // En desarrollo Vite inyecta estilos y scripts en línea; la CSP solo se aplica en producción.
  if ((h.get("content-type") ?? "").includes("text/html") && !import.meta.env.DEV) {
    h.set("content-security-policy", CSP);
    h.set("cache-control", "no-store");
  }
  return res;
});
