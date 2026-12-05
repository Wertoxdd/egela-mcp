// Quita tokens de cualquier texto antes de mostrarlo o registrarlo.

const TOKEN_PARAM = /((?:wstoken|token)=)[^&\s"']+/gi;
const HEX32 = /\b[0-9a-f]{32}\b/gi; // forma de los tokens de Moodle

export function redact(text: string, ...secrets: (string | undefined | null)[]): string {
  let out = String(text);
  for (const s of secrets) {
    if (s && s.length >= 8) out = out.split(s).join("***");
  }
  return out.replace(TOKEN_PARAM, "$1***").replace(HEX32, "***");
}

/** Mensaje de error seguro: nunca incluye la pila ni datos sensibles. */
export function safeMessage(err: unknown, ...secrets: (string | undefined | null)[]): string {
  const msg = err instanceof Error ? err.message : String(err);
  return redact(msg, ...secrets).slice(0, 500);
}
