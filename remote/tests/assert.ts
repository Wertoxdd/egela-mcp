// Aserciones mínimas (sin dependencias de red).
export function assert(cond: unknown, msg = "Aserción fallida"): asserts cond {
  if (!cond) throw new Error(msg);
}
export function assertEquals(a: unknown, b: unknown, msg?: string) {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error(msg ?? `Esperado ${sb}\nObtenido ${sa}`);
}
export function assertStringIncludes(s: string, sub: string) {
  if (!s.includes(sub)) throw new Error(`«${s.slice(0, 300)}» no contiene «${sub}»`);
}
export function assertNotIncludes(s: string, sub: string) {
  if (s.includes(sub)) throw new Error(`El texto no debería contener «${sub}»`);
}
// deno-lint-ignore no-explicit-any
export async function assertRejects(fn: () => Promise<unknown>, cls?: any, sub?: string): Promise<Error> {
  try {
    await fn();
  } catch (e) {
    if (cls && !(e instanceof cls)) throw new Error(`Error de tipo inesperado: ${(e as Error)?.constructor?.name}: ${(e as Error).message}`);
    if (sub && !String((e as Error).message).includes(sub)) throw new Error(`El error «${(e as Error).message}» no contiene «${sub}»`);
    return e as Error;
  }
  throw new Error("Se esperaba un error y no lo hubo");
}
