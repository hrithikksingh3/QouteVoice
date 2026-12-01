# Security — how QuoteVoice is protected

## 1. The mindset (explain it like this)
> Security is not one feature; it is **many small layers** so that when one fails, another still stops the attacker. And every claim is backed by a **test** — "I believe it's secure" is weak, "this test fails if it breaks" is strong.

## 2. Research that guided the work
Vibe-coded / AI-generated apps fail in predictable ways. Sources reviewed: the *vibe-coding security checklists* (Fingerprint, DEV Community, Invicti, Appwrite), the **OWASP Top 10:2025** (A01 *Broken Access Control* is still #1 and now includes SSRF), and **Cloudflare's Workers best-practice and Turnstile/rate-limiting guidance**. The recurring failures and our answer:

| Common failure in AI-built apps | What QuoteVoice does | Proof |
|---|---|---|
| Pages work but **ownership checks are missing** (users read each other's data) | Every query has `"UserId" = <token user>`; foreign ids → 404 | `tenant isolation (IDOR)` test hits 16 endpoints as another user |
| A **new endpoint is forgotten** and left open | **Deny by default**: `/api/v1/*` needs a session unless on a 9-pattern allow-list | `deny by default` test enumerates *every registered route* and expects 401 |
| **Hard-coded secrets / keys in the repo** | Secrets only in Cloudflare secrets/`.dev.vars` (git-ignored); **secret scanner** runs in CI | `npm run check:secrets` (proven to catch a planted fake key); git history scanned clean |
| **SQL injection** from string-built queries | Only parameterised SQL; `LIKE` wildcards escaped | test sends `Robert'); DROP TABLE…` and `%` |
| **No input validation** | Zod on every body; bounded lengths, counts, ranges | validation tests (negative qty, absurd discount, bad dates…) |
| **Missing security headers** | API: `nosniff`, `DENY`, HSTS, CSP `default-src 'none'`, Permissions-Policy, `no-store`. Site (Render): CSP, HSTS, COOP, etc. | header tests; `render.yaml` |
| **Permissive CORS** | allow-list only; no `*` | CORS preflight test |
| **Verbose errors / stack traces** | generic body + request id; logs hold *type only* | error-shape tests |
| **No rate limiting / bot protection** | Postgres limiter, account lock, per-user limiter, **optional Turnstile** | rate-limit tests; Turnstile test |
| **Weak passwords & plaintext/fast hashes** | password never reaches the server; 600k-round PBKDF2 in the browser; breach check; strength meter | `authentication` tests; KDF vector test |
| **Vulnerable dependencies** | `npm audit` in CI (**0 findings**); Dependabot weekly; Next.js upgraded | `npm run audit:prod` |
| **Re-test after every AI change** | 92 automated tests run in CI on every push | CI workflow |

## 3. The layers (outside → inside)
1. **Network:** HTTPS everywhere (Render + Cloudflare), HSTS. Cloudflare absorbs volumetric DDoS.
2. **Browser rules:** CSP (only our scripts), `X-Frame-Options: DENY` (no clickjacking), `nosniff`.
3. **Request gate (`app.ts`):** size limit → CORS allow-list → CSRF (custom header + Origin) → **auth (deny by default)** → per-user rate limit.
4. **Input gate:** Zod validation; UUID checks.
5. **Data gate:** parameterised SQL, always scoped to the user.
6. **Output gate:** React escapes HTML; PDF writer escapes strings; XLSX uses inline strings + XML escaping + formula guard; errors are generic.
7. **Secrets:** Cloudflare secrets only; never logged.
8. **Detection:** audit log (login, password change, export, delete…), activity list in Settings, `wrangler tail`.

## 4. Authentication & sessions (summary — full detail in [authentication](authentication.md))
HttpOnly + Secure + SameSite=Strict cookies · 15-min access / 14-day single-use rotating refresh · server-side revocable sessions · account lock · uniform errors · password never sent to the server.

## 5. Specific protections
| Threat | Defence |
|---|---|
| **XSS** | React auto-escaping; no `dangerouslySetInnerHTML`; strict CSP; API returns JSON only (`default-src 'none'`). *Known trade-off:* CSP allows `'unsafe-inline'` scripts because the static export needs inline bootstrap code. |
| **CSRF** | SameSite=Strict, custom header, Origin allow-list, CORS allow-list. |
| **Clickjacking** | `X-Frame-Options: DENY` + CSP `frame-ancestors 'none'`. |
| **Brute force / stuffing** | per-IP + per-email limits, lock after 8, optional Turnstile, uniform error, equal-work for unknown users. |
| **Session theft** | HttpOnly cookies, rotation, immediate revocation, "sign out everywhere". |
| **Account takeover via reset** | tokens are signed, 30 min, single-use (bound to the password hash), in the URL fragment; reset revokes all sessions. |
| **IDOR** | scope by `UserId`; foreign ids → 404 (not 403, so existence isn't leaked). |
| **Mass assignment** | Zod strips unknown fields; the client can't set `UserId`, `Status` or totals. |
| **File upload abuse** | allow-list types, **magic-byte** check, 1 MB cap, random names, SVG rejected, `nosniff` + sandbox CSP on serve, browser re-encodes to JPEG. |
| **SSRF** | the API never fetches a user-supplied URL; logos are read by internal id. |
| **Path traversal** | no file system; ids are 32-hex strings validated by regex. |
| **Formula injection** | Excel cells starting `= + - @` are prefixed with `'`. |
| **Email abuse** | auth required, idempotent sends, daily provider cap, per-user limiter. |
| **Data leakage** | export contains only your rows and no hashes; logs contain no PII/secrets. |
| **Breached passwords** | HIBP k-anonymity check at sign-up / reset / change. |

## 6. Optional hardening you can switch on
- **Cloudflare Turnstile:** create a free widget, run `wrangler secret put TURNSTILE_SECRET`, set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in Render, redeploy. Forms then show the check and the API enforces it.
- **Cloudflare dashboard rate-limit rule** (1 rule is free) on `/api/v1/auth/*` as an edge layer in front of the app limiter.
- **Custom domain** on Cloudflare (adds WAF managed rules on paid plans).

## 7. Secrets management
| Secret | Where | Never |
|---|---|---|
| `DATABASE_URL`, `JWT_KEY`, `RESEND_API_KEY`, `RESEND_FROM`, `TURNSTILE_SECRET` | `wrangler secret put` (prod), `apps/worker/.dev.vars` (local, git-ignored) | in git, in the frontend, in logs |
Rotate by `wrangler secret put` again. Rotating `JWT_KEY` signs everyone out (acceptable, and a good emergency lever).

## 8. Logging & privacy
Logs = request id + exception **type** (+ our own safe messages). Never passwords, tokens, SQL, provider bodies or emails. The audit table holds event types and ids only.

## 9. What is *not* covered (be honest in interviews)
- No WAF on the free plan; no SOC/IDS.
- The server can't enforce a password policy (it sees only a derived key).
- Per-user limiter is in-memory per Worker instance (best effort); the DB limiter covers auth.
- No MFA/2FA yet (the natural next feature: TOTP via WebCrypto).
- No Postgres row-level security (RLS) — defence-in-depth idea for later.
- CSP uses `'unsafe-inline'` for scripts (static-export constraint).

## 10. How to verify yourself
```powershell
npm test                 # 92 tests incl. deny-by-default + tenant isolation
npm run check:secrets    # credential scanner
npm run audit:prod       # dependency vulnerabilities (should say 0)
```
Manual: log in as user A, copy a quotation id, log in as user B and request it → expect 404.

## 11. Production security checklist
- [ ] All secrets set via `wrangler secret put`; none in git (`npm run check:secrets` clean)
- [ ] `ALLOWED_ORIGINS` = exact site origin, no trailing slash
- [ ] `AUTH_SECURE_COOKIES` = true; `AUTH_SAME_SITE` = Strict (or Lax with same-site domains)
- [ ] CI green (tests, audit, secret scan, bundle check)
- [ ] Resend domain verified (SPF/DKIM)
- [ ] Turnstile enabled (recommended) · edge rate-limit rule added
- [ ] Old credentials from the previous stack rotated; local `.env` deleted
- [ ] External uptime monitor on `/health/live`

## 12. Added 2026-12-01 — abuse and bot controls
- **Signup policy**: open / invite / closed + user cap (`appSettings.ts`); invite codes stored as SHA-256 hashes, shown once.
- **Disposable-email blocklist** (`disposable.ts`) at registration.
- **Verified email required to send quotations** (`EMAIL_NOT_VERIFIED`) stops the app being used as a spam relay.
- **Per-account quotas** (`limits.ts`, `QUOTA_EXCEEDED`) bound storage per user.
- **Disabled users** are rejected on every request (`requireAuth` joins `DisabledAt`) and their sessions revoked.
- **Admin routes**: session + `ADMIN_EMAILS` + verified email; non-admins get `404`. The deny-by-default test enumerates the admin routes.
- Existing: Turnstile (optional), Postgres fixed-window rate limits, per-user limiter, breached-password check.
- **Custom origins** are an explicit allow-list (`ALLOWED_ORIGINS`); links in emails use `WEB_ORIGIN`.
