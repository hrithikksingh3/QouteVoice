/**
 * Client-side key stretching. The browser derives a 256-bit key from the password and sends
 * only that key to the API (the Cloudflare Workers free plan has ~10 ms of CPU per request,
 * far too little for a strong password KDF). PBKDF2-SHA256, 600,000 iterations (OWASP 2023),
 * with a salt bound to the normalised email address.
 *
 * Keep in sync with apps/worker/test/helpers.ts (tests assert the same vector).
 */
export const KDF_ITERATIONS = 600_000;

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function deriveAuthKey(email: string, password: string, iterations = KDF_ITERATIONS): Promise<string> {
  const enc = new TextEncoder();
  const salt = await crypto.subtle.digest("SHA-256", enc.encode("quotevoice:v1:" + email.trim().toLowerCase()));
  const key = await crypto.subtle.importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return toBase64Url(new Uint8Array(bits));
}
