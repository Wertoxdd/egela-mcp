import type { APIRoute } from "astro";
import { createMcpHandler } from "../lib/mcp.ts";
import { verifyBearer } from "../lib/oauth.ts";
import { loadEgelaToken, oauthDeps } from "../lib/server.ts";
import { baseUrl, LIMITS } from "../lib/config.ts";

let handler: ((req: Request) => Promise<Response>) | null = null;

function getHandler() {
  if (!handler) {
    const d = oauthDeps();
    handler = createMcpHandler({
      verify: (req) => verifyBearer(d, req),
      allow: (userId) => d.db.rateHit(`mcp:${userId}`, LIMITS.mcpPerMinute, 60),
      loadToken: loadEgelaToken,
      deleteLink: (userId) => d.db.deleteLink(userId),
      baseUrl: baseUrl(),
    });
  }
  return handler;
}

export const ALL: APIRoute = ({ request }) => getHandler()(request);
