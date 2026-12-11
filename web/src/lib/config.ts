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
  authPerMinutePerIp: 10,
  registerPerHourPerIp: 20,
};

export const ALLOWED_REDIRECT_HOSTS = Object.freeze([
  "claude.ai",
  "claude.com",
  "chatgpt.com",
  "chat.openai.com",
  "gemini.google.com",
  "localhost",
  "127.0.0.1",
]);

export function env(name: string): string {
  const value = process.env[name]?.trim(); // los valores pegados por terminal pueden traer salto de línea
  if (!value) throw new Error(`Falta la variable de entorno ${name}`);
  return value;
}

export function baseUrl(): string {
  return (process.env.PUBLIC_BASE_URL || "https://egela-mcp.vercel.app").replace(/\/+$/, "");
}
