// Configuración leída de los secretos de Edge Functions.
import { DESPLIEGUE } from "./despliegue.ts";

export const EGELA_URL = "https://egela.ehu.eus";
export const EGELA_HOST = "egela.ehu.eus";

export const LINK_DAYS = 30;
export const MAX_READ_BYTES = 20 * 1024 * 1024;
export const MAX_PAGES_PER_READ = 10;

export const LIMITS = {
  userPerMinute: 60,
  userPerDay: 2000,
  egelaGlobalPerMinute: 600,
  linkPerHour: 10,
};

export function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Falta la variable de entorno ${name}`);
  return value;
}

export function supabaseUrl(): string {
  return env("SUPABASE_URL").replace(/\/+$/, "");
}

export function webUrl(): string {
  return (Deno.env.get("WEB_URL") || DESPLIEGUE.webUrl).replace(/\/+$/, "");
}

export function extractorUrl(): string {
  const url = Deno.env.get("EXTRACTOR_URL") || DESPLIEGUE.extractorUrl;
  if (!url) throw new Error("Falta la variable de entorno EXTRACTOR_URL");
  return url;
}

export function mcpResourceUrl(): string {
  return `${supabaseUrl()}/functions/v1/mcp`;
}
