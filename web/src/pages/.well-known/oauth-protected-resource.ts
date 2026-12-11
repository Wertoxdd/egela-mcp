import type { APIRoute } from "astro";
import { protectedResourceMetadata } from "../../lib/oauth.ts";
import { baseUrl } from "../../lib/config.ts";
import { json } from "../../lib/server.ts";

export const GET: APIRoute = () => json(protectedResourceMetadata(baseUrl()), 200, { "access-control-allow-origin": "*" });
