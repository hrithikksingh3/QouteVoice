# Threat model

| Threat | Control |
|---|---|
| Credential stuffing / brute force | Per-IP and per-email limits (Postgres), 8-failure 15-minute lock, uniform error and timing for unknown accounts |
| Account takeover | Passwords never leave the browser (600k-iteration PBKDF2 key); HttpOnly/Secure/SameSite=Strict cookies; refresh rotation; revocable sessions; reset invalidates all sessions |
| Password-hash theft from the DB | Stored value is a salted SHA-256 of a 256-bit derived key; guessing requires the full browser-side KDF per attempt |
| XSS | React escaping, strict CSP on the static host, no HTML rendering of user content, JSON-only API |
| CSRF | Custom header + Origin allow-list + SameSite=Strict + CORS allow-list |
| SQL injection | Parameterised queries only; LIKE wildcards escaped |
| IDOR / tenant leakage | Every query scoped by `UserId` from the token; foreign ids return 404; covered by an exhaustive test |
| SSRF | The API makes no user-directed fetches; logos are read by internal id only |
| Malicious uploads / path traversal | Type allow-list + magic bytes, 1 MB cap, generated ids, no filenames used, `nosniff` + sandbox CSP, SVG rejected |
| Formula / document injection | XLSX inline strings + apostrophe guard; PDF writer escapes and restricts to Latin-1 |
| Email abuse | Auth required, idempotent sends, recipient chosen per request, Resend daily cap, per-user rate limit |
| API abuse / DoS | 2 MB body cap, pagination caps, 200-line cap, Cloudflare's network protection; accepted residual: in-memory per-user limiter is per-isolate |
| Privilege escalation | No roles exist; one tenant per user |
| Data leakage in logs/errors | Generic error bodies; logs hold request id and exception type only |
| Residual risks | Server cannot enforce password policy (browser enforces); free-tier limits are availability risks; no WAF on the free plan |
