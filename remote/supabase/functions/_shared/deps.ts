// Dependencias con versión fijada. Solo se importan desde aquí.
export { McpServer } from "npm:@modelcontextprotocol/sdk@1.32.2/server/mcp.js";
export { WebStandardStreamableHTTPServerTransport } from "npm:@modelcontextprotocol/sdk@1.32.2/server/webStandardStreamableHttp.js";
export { z } from "npm:zod@3.25.76";
export { createRemoteJWKSet, jwtVerify } from "npm:jose@6.2.18";
export type { JWTPayload, JWTVerifyGetKey } from "npm:jose@6.2.18";
export { default as postgres } from "npm:postgres@3.4.7";
