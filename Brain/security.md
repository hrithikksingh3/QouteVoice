# Security

- **Passwords**: never reach the server. The browser derives a 256-bit key (PBKDF2-SHA256, 600,000 iterations, salt = SHA-256 of normalised email); the Worker stores `v2$salt$sha256(salt:key)` and compares in constant time. Unknown accounts take the same code path. 8 failures lock the account 15 minutes; per-IP and per-email limits apply (`RateLimits` table). Trade-off: server-side password policy cannot be enforced (the browser enforces length ≥ 12).
- **Sessions**: HttpOnly, Secure, SameSite=Strict cookies, path `/api`; refresh rotation is atomic; logout and password reset revoke sessions immediately; no tokens in browser storage.
- **CSRF**: writes require `X-QuoteVoice-Request: 1` and an allow-listed `Origin`; CORS only for `ALLOWED_ORIGINS`.
- **Recovery links**: signed, 30-minute, purpose-bound tokens tied to the current password hash (single use); delivered in the URL fragment; identical response whether or not the account exists.
- **Injection**: parameterised SQL only; LIKE wildcards escaped; Zod validation on every body; React escapes output; the PDF writer escapes strings and restricts to Latin-1; XLSX uses inline strings, XML-escaping and an apostrophe guard against `= + - @`.
- **Uploads**: type allow-list + magic-byte check, 1 MB cap, generated names, KV storage, served with `nosniff` and a sandbox CSP; SVG rejected. The browser also re-encodes logos. Documents only read logos by our own file IDs (no SSRF).
- **Headers**: nosniff, DENY framing, HSTS, referrer policy (API); CSP and others on the static site (`render.yaml`). Responses default to `no-store`.
- **Secrets**: only in Wrangler secrets / `.dev.vars`; nothing sensitive is logged (errors log type + request ID only).
- **Dependencies**: `npm audit` runs in CI.
- **Known limits**: free-plan rate limiting is DB-based fixed windows; the shared Render egress IP means per-IP limits are generous and the per-email limit does the real work.
