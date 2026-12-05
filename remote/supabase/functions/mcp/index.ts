// Edge Function `mcp`: servidor MCP remoto de eGela.
// verify_jwt = false en config.toml: la verificación (y el rechazo de sesiones web) se hace aquí.

import { bearer, verifyCaller } from "../_shared/auth.ts";
import { LIMITS, mcpResourceUrl, supabaseUrl, webUrl } from "../_shared/config.ts";
import { keyringFromEnv } from "../_shared/crypto.ts";
import { deleteLink, loadToken, rateHit } from "../_shared/db.ts";
import { extractRemote } from "../_shared/extract_client.ts";
import { createMcpHandler } from "../_shared/mcp_handler.ts";

const ring = keyringFromEnv();

const handler = createMcpHandler({
  verify: (req) => verifyCaller(bearer(req), "oauth"),
  allow: async (userId) =>
    (await rateHit(`u:${userId}:m`, "1 minute", LIMITS.userPerMinute)) &&
    (await rateHit(`u:${userId}:d`, "1 day", LIMITS.userPerDay)) &&
    (await rateHit("g:egela:m", "1 minute", LIMITS.egelaGlobalPerMinute)),
  loadToken: (userId) => loadToken(ring, userId),
  deleteLink: async (userId) => void (await deleteLink(userId)),
  extractor: (data, filename, from, to) => extractRemote(data, filename, from, to),
  resourceUrl: mcpResourceUrl(),
  authServer: `${supabaseUrl()}/auth/v1`,
  webUrl: webUrl(),
});

Deno.serve(handler);
