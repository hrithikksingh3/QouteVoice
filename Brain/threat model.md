# Threat model

A threat model answers four questions: **What are we protecting? Who might attack? How? What stops them?**

## 1. Assets (what we protect)
1. **User accounts & sessions** (access = everything)
2. **Business data**: clients' contact details, prices, quotations
3. **The ability to send email as the platform** (reputation)
4. **Availability** (it must stay up on free tiers)
5. **Secrets** (database URL, signing key, provider keys)

## 2. Attackers
| Who | Wants |
|---|---|
| Opportunistic bots | credential stuffing, spam, free email relay |
| Curious/malicious user | another tenant's data (IDOR), free resources |
| Phisher | steal sessions/passwords |
| Insider/mistake | leak a secret in git or logs |
| Supply-chain | malicious/vulnerable dependency |

## 3. Trust boundaries
```mermaid
flowchart LR
  A["Internet / browser<br/>UNTRUSTED"] -->|"HTTPS + CSP + CORS + CSRF"| B["Render static site"]
  A -->|"/api (rewrite)"| C["Worker<br/>validates EVERYTHING"]
  C -->|"parameterised SQL, scoped by UserId"| D[("Neon")]
  C -->|"API key (secret)"| E["Resend"]
```
Rule: **everything crossing from the browser is untrusted** — body, query, headers, file names, ids.

## 4. Threats → controls → tests
| Threat (STRIDE) | Scenario | Control | Evidence |
|---|---|---|---|
| **S**poofing | stuff stolen passwords | rate limits, lock, Turnstile (opt), breach check, uniform errors | `authentication` tests |
| Spoofing | forge a session token | HMAC-signed JWT + server session row; `alg:none` rejected; token `typ` checked | tamper/expiry tests |
| **T**ampering | change price/total in the request | server recomputes; totals not accepted from client | `edits drafts` test |
| Tampering | SQL injection | parameterised SQL, whitelisted `ORDER BY` | injection test |
| **R**epudiation | "I never deleted that" | audit log of sensitive actions | audit assertions |
| **I**nformation disclosure | read another user's quotation (IDOR) | `UserId` scope; 404 | tenant isolation test (16 ops) |
| Info disclosure | error messages leak internals | generic errors, request id | error-shape tests |
| Info disclosure | secrets in git/logs | scanner, safe logging, history scan | `check:secrets` |
| Info disclosure | reset token in logs/Referer | URL **fragment** | design + test of link format |
| **D**enial of service | flood the API | Cloudflare edge, per-user/IP limits, body caps, pagination caps | rate-limit tests |
| DoS | huge uploads | 1 MB cap + 2 MB body cap | upload tests |
| DoS | burn free-tier DB hours | no keep-alive pings; daily cron only | design |
| **E**levation of privilege | call an endpoint meant for logged-in users | **deny-by-default** + route enumeration test | `account.test.ts` |
| EoP | mass assignment (set `UserId`, status) | Zod strips unknown fields | validation tests |
| XSS | inject script via names | React escaping, CSP, JSON API | CSP + design |
| CSRF | forged cross-site POST | SameSite=Strict, header, Origin | CSRF tests |
| Clickjacking | frame the app | `X-Frame-Options: DENY`, `frame-ancestors 'none'` | headers |
| SSRF | make server fetch internal URL | no user-directed fetch; logos by internal id | design |
| Path traversal | `../../secret` as file id | ids validated as 32-hex; no filesystem | file-id test |
| Malicious upload | polyglot/exe/SVG-script | magic bytes, allow-list, `nosniff`, sandbox CSP | upload tests |
| Formula injection | `=cmd` in client name | inline strings + `'` prefix | Excel test |
| Email abuse | use us as a spam relay | auth + idempotency + provider cap + limiter | email tests |
| Account takeover via reset | reuse/forge reset link | signed, 30 min, bound to password hash, revokes sessions | reset tests |
| Dependency compromise | vulnerable package | `npm audit` in CI, Dependabot | 0 findings |
| Token confusion | use reset token as access token | `typ` claim checked | confusion test |

## 5. Residual risks (accepted, documented)
No MFA yet · no WAF on the free plan · in-memory per-user limiter is per-instance · CSP allows inline scripts · password policy enforced only in the browser · single-region database.

## 6. Review triggers
Re-read this page whenever you add: a public route, file handling, a third-party call, a new secret, a new place that renders user text.

## 7. Added 2026-12-01
| Threat | Control | Test |
|---|---|---|
| Bot mass-registration fills the 512 MB DB | closed/invite mode, `MAX_USERS`, disposable block, Turnstile, rate limits, quotas, unverified-account cleanup | `admin.test.ts`, `api.test.ts` |
| Spam relay through "send quotation" | verified email required + Resend limits + per-user rate limit | `api.test.ts` |
| Someone claims the owner's email to get admin | admin needs `ADMIN_EMAILS` **and** a verified email; others get 404 | `admin.test.ts` |
| Disabled/abusive user keeps working | `DisabledAt` checked per request, sessions revoked | `admin.test.ts` |
| Accidental data loss from hard delete | confirmation dialogs, `cascade`/`force` flags needed for dependent data | `api.test.ts` |
| Malformed Excel from untrusted names | XML escaping + validity test over all parts | `xlsx.test.ts` |

Residual: hard deletes cannot be undone (by design); mitigate with *Download my data*.
