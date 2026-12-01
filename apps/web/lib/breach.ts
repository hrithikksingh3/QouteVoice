/**
 * Checks a password against the Have I Been Pwned "Pwned Passwords" range API using k-anonymity:
 * only the first 5 characters of the password's SHA-1 hash leave the browser, never the password.
 * Fails open (returns 0) if the service cannot be reached, so sign-up is never blocked by an outage.
 */
export async function breachCount(password: string): Promise<number> {
  try {
    const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password));
    const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    const response = await fetch("https://api.pwnedpasswords.com/range/" + hex.slice(0, 5), { headers: { "Add-Padding": "true" }, signal: AbortSignal.timeout(4000) });
    if (!response.ok) return 0;
    for (const line of (await response.text()).split("\n")) {
      const [suffix, count] = line.trim().split(":");
      if (suffix === hex.slice(5)) return Number(count) || 0;
    }
    return 0;
  } catch { return 0; }
}
