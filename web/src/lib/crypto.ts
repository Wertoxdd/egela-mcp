// Cifrado de los tokens de eGela: AES-256-GCM con WebCrypto.
//
// * La clave maestra está en un secreto (EGELA_ENC_KEYS), nunca en la base de datos.
// * De ella se deriva una clave por usuario con HKDF (info = user_id).
// * El user_id va además como dato asociado (AAD): una fila copiada a otro usuario no se descifra.
// * IV aleatorio de 12 bytes en cada cifrado.

const enc = new TextEncoder();
const dec = new TextDecoder();
const SALT = enc.encode("egela-mcp/token/v1");

/** Copia a un Uint8Array respaldado por ArrayBuffer (lo que exige WebCrypto en los tipos de TS). */
function ab(x: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(x);
}

export interface Keyring {
  current: number;
  keys: Map<number, Uint8Array>; // claves maestras de 32 bytes por versión
}

function b64decode(s: string): Uint8Array {
  const bin = atob(s.trim());
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Lee EGELA_ENC_KEYS = {"1":"<base64 32 bytes>", ...} y EGELA_ENC_CURRENT = "1". */
export function keyringFromEnv(): Keyring {
  // Forma sencilla: una sola clave (versión 1). Evita comillas, que PowerShell 5.1 estropea al pasarlas.
  const single = process.env.EGELA_ENC_KEY?.trim();
  if (single && !process.env.EGELA_ENC_KEYS) return parseKeyring(JSON.stringify({ 1: single }), 1);
  const raw = process.env.EGELA_ENC_KEYS?.trim();
  const current = Number(process.env.EGELA_ENC_CURRENT?.trim() || "1");
  if (!raw || !Number.isInteger(current)) throw new Error("Configuración de cifrado incompleta");
  return parseKeyring(raw, current);
}

export function parseKeyring(raw: string, current: number): Keyring {
  const obj = JSON.parse(raw) as Record<string, string>;
  const keys = new Map<number, Uint8Array>();
  for (const [v, k] of Object.entries(obj)) {
    const bytes = b64decode(k);
    if (bytes.length !== 32) throw new Error(`La clave ${v} no tiene 32 bytes`);
    keys.set(Number(v), bytes);
  }
  if (!keys.has(current)) throw new Error("La versión de clave actual no existe");
  return { current, keys };
}

async function userKey(master: Uint8Array, userId: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", ab(master), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: SALT, info: enc.encode(`user:${userId}`) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export interface Sealed {
  ciphertext: Uint8Array;
  iv: Uint8Array;
  keyVersion: number;
}

export async function sealToken(ring: Keyring, userId: string, token: string): Promise<Sealed> {
  const key = await userKey(ring.keys.get(ring.current)!, userId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(userId) },
    key,
    enc.encode(token),
  );
  return { ciphertext: new Uint8Array(ct), iv, keyVersion: ring.current };
}

export async function openToken(ring: Keyring, userId: string, sealed: Sealed): Promise<string> {
  const master = ring.keys.get(sealed.keyVersion);
  if (!master) throw new Error("Clave de cifrado retirada: hay que volver a vincular.");
  const key = await userKey(master, userId);
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: ab(sealed.iv), additionalData: enc.encode(userId) },
    key,
    ab(sealed.ciphertext),
  );
  return dec.decode(pt);
}

/** Compara en tiempo constante (para firmas). */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function hmacSha256(secret: string, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, ab(data)));
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === "string" ? enc.encode(data) : data;
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", ab(bytes)));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Valor aleatorio en base64url (por defecto 32 bytes = 256 bits). */
export function randomToken(bytes = 32): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString("base64url");
}
