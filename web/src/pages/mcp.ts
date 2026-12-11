import type { APIRoute } from "astro";
import { createMcpHandler } from "../lib/mcp.ts";
import { verifyBearer } from "../lib/oauth.ts";
import { ipAllowed, json, loadEgelaToken, oauthDeps } from "../lib/server.ts";
import { baseUrl, LIMITS } from "../lib/config.ts";

let handler: ((req: Request) => Promise<Response>) | null = null;

function getHandler() {
  if (!handler) {
    const d = oauthDeps();
    handler = createMcpHandler({
      verify: (req) => verifyBearer(d, req),
      allow: (userId) => d.db.rateHit(`mcp:${userId}`, LIMITS.mcpPerMinute, 60),
      allowHeavy: async (userId) =>
        (await d.db.rateHit(`doc:${userId}`, LIMITS.docsPerMinute, 60)) && (await d.db.rateHit(`docdia:${userId}`, LIMITS.docsPerDay, 86_400)),
      loadToken: loadEgelaToken,
      deleteLink: (userId) => d.db.deleteLink(userId),
      baseUrl: baseUrl(),
    });
  }
  return handler;
}

export const ALL: APIRoute = async ({ request }) => {
  // Límite por IP antes de mirar el token, para que tokens inventados no saturen la base de datos.
  if (!(await ipAllowed(request, "mcp-ip", LIMITS.mcpPerMinutePerIp, 60))) {
    return json({ error: "rate_limited", error_description: "Demasiadas peticiones. Espera un minuto." }, 429, { "retry-after": "60" });
  }
  return getHandler()(request);
};
