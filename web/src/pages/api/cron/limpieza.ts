import type { APIRoute } from "astro";
import { timingSafeEqual } from "../../../lib/crypto.ts";
import { env } from "../../../lib/config.ts";
import { json, oauthDeps } from "../../../lib/server.ts";

export const GET: APIRoute = async ({ request }) => {
  const got = new TextEncoder().encode(request.headers.get("authorization") ?? "");
  const want = new TextEncoder().encode(`Bearer ${env("CRON_SECRET")}`);
  if (!timingSafeEqual(got, want)) return json({ error: "no autorizado" }, 401);
  await oauthDeps().db.cleanup();
  return json({ ok: true });
};
