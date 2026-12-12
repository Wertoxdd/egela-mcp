// Configuración del servidor (variables de entorno de Vercel).

export const EGELA_URL = "https://egela.ehu.eus";
export const EGELA_HOST = "egela.ehu.eus";

export const LINK_DAYS = 30;
export const MAX_READ_BYTES = 20 * 1024 * 1024;
export const MAX_PAGES_PER_READ = 10;
export const MAX_SEARCH_PAGES = 300;

export const TTL = {
  accessSeconds: 3600,
  codeSeconds: 60,
  transactionSeconds: 600,
  sessionSeconds: 3600,
};

export const LIMITS = {
  mcpPerMinute: 60,
  mcpPerMinutePerIp: 240,
  docsPerMinute: 6,
  docsPerDay: 150,
  registerGlobalPerHour: 300,
  authPerMinutePerIp: 10,
  registerPerHourPerIp: 20,
};

/**
 * Direcciones de retorno OAuth permitidas: host y ruta exactos de cada cliente conocido.
 * (Validar solo el host dejaba registrar cualquier ruta de esos dominios.)
 */
export const ALLOWED_REDIRECTS: readonly { hosts: readonly string[]; path: RegExp; http?: boolean }[] = Object.freeze([
  { hosts: ["claude.ai", "claude.com"], path: /^\/api\/mcp\/auth_callback$/ },
  { hosts: ["agent.meta.ai"], path: /^\/api\/hatch\/oauth\/callback$/ },
  { hosts: ["chatgpt.com"], path: /^\/connector_platform_oauth_redirect$/ },
  { hosts: ["chatgpt.com"], path: /^\/connector\/oauth\/[A-Za-z0-9_-]{1,64}$/ },
  { hosts: ["localhost", "127.0.0.1"], path: /^\/(oauth\/)?callback(\/[A-Za-z0-9_-]{1,64})?$/, http: true }, // Claude Code, inspector, Codex (añade un id)
]);

export function env(name: string): string {
  const value = process.env[name]?.trim(); // los valores pegados por terminal pueden traer salto de línea
  if (!value) throw new Error(`Falta la variable de entorno ${name}`);
  return value;
}

export function baseUrl(): string {
  return (process.env.PUBLIC_BASE_URL || "https://egela-mcp.vercel.app").replace(/\/+$/, "");
}
