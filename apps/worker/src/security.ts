const enc = new TextEncoder();

export const base64url = {
  encode(bytes: Uint8Array): string {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  decode(text: string): Uint8Array<ArrayBuffer> {
    const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
    const bin = atob(padded);
    return Uint8Array.from(bin, c => c.charCodeAt(0));
  },
};

export function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const hmacKey = (secret: string, usage: KeyUsage[]) =>
  crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, usage);

export type Claims = Record<string, unknown> & { exp: number };

/** HS256 JWT. */
export async function signJwt(claims: Record<string, unknown>, secret: string): Promise<string> {
  const head = base64url.encode(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const body = base64url.encode(enc.encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret, ["sign"]), enc.encode(`${head}.${body}`));
  return `${head}.${body}.${base64url.encode(new Uint8Array(sig))}`;
}

export async function verifyJwt(token: string, secret: string, expected: { iss?: string; aud?: string } = {}): Promise<Claims | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret, ["verify"]), base64url.decode(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`) as BufferSource);
    if (!ok) return null;
    const header = JSON.parse(new TextDecoder().decode(base64url.decode(parts[0])));
    if (header.alg !== "HS256") return null;
    const claims = JSON.parse(new TextDecoder().decode(base64url.decode(parts[1]))) as Claims;
    if (typeof claims.exp !== "number" || claims.exp * 1000 <= Date.now()) return null;
    if (expected.iss && claims.iss !== expected.iss) return null;
    if (expected.aud && claims.aud !== expected.aud) return null;
    return claims;
  } catch { return null; }
}

/**
 * Password storage.
 *
 * The Workers free plan allows ~10 ms of CPU per request, far too little for a strong
 * password KDF (600k-iteration PBKDF2 takes hundreds of ms). So key stretching runs in the
 * user's browser (see apps/web/lib/kdf.ts: PBKDF2-SHA256, 600,000 iterations, salt bound to the
 * email) and the API receives only that 256-bit derived key, never the password. The Worker
 * stores a salted SHA-256 of the derived key. A database leak therefore still forces an
 * attacker to run the full 600k-iteration KDF per password guess.
 */
export const DERIVED_KEY = /^[A-Za-z0-9_-]{43}$/;

export async function hashPassword(derivedKey: string): Promise<string> {
  const salt = base64url.encode(crypto.getRandomValues(new Uint8Array(16)));
  return `v2$${salt}$${await sha256Hex(`${salt}:${derivedKey}`)}`;
}

export async function verifyPassword(derivedKey: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "v2" || !salt || !hash) return false; // legacy hashes: the user must reset the password
  return timingSafeEqual(enc.encode(await sha256Hex(`${salt}:${derivedKey}`)), enc.encode(hash));
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value)));
  return Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
}

export const randomToken = (bytes = 48) => base64url.encode(crypto.getRandomValues(new Uint8Array(bytes)));
