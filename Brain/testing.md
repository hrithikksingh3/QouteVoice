# Testing

**92 automated tests** run on every push (`npm test`): **79 backend + 13 frontend**. They run with **no accounts, no network, no database server**.

## 1. The testing pyramid here
```mermaid
flowchart TB
  A["Browser checks (manual, with a real browser)<br/>register → build → download → send"] --> B
  B["HTTP integration tests (the real Hono app + real Postgres engine)<br/>≈50 tests"] --> C
  C["Unit tests (money, PDF writer, email adapter, migrations)<br/>≈29 tests"] --> D
  D["Frontend component + guard tests<br/>13 tests"]
```

## 2. How the backend tests get a real database
`test/helpers.ts` starts **PGlite** — a real PostgreSQL compiled to WebAssembly, running in-process. Tests apply the **same `ensureSchema` migration path as production**, then call the app with `app.fetch(new Request(...))`. A `Session` helper behaves like a browser (cookie jar, CSRF header, origin, and derives the password key exactly like the frontend). Fakes: email (records messages), KV (in-memory), Turnstile verifier.

> Why this is powerful: tests execute real SQL (constraints, transactions, `jsonb`), not mocks.

## 3. What each file covers
| File | Covers |
|---|---|
| `api.test.ts` | auth (cookies, hashing, lockout, rate limit, rotation, logout, tamper/expiry, reset), CSRF/CORS/headers, SQL-injection strings, **tenant isolation (16 endpoints)**, catalog CRUD, uploads, quotation lifecycle, PDF/XLSX content, email idempotency & failures, trailing slashes, starter services, user rate limit, **full E2E workflow** |
| `account.test.ts` | **deny-by-default enumeration**, public-route list, API CSP, password change, sign-out-everywhere, export, **account deletion**, settings persistence, **sequential numbering under concurrency**, PDF options, list totals/sort/search, dashboard KPIs, Turnstile |
| `money.test.ts` | pricing formula, rounding, limits, huge values, formula-injection helper, text cleaning |
| `pdfwriter.test.ts` | font metrics, escaping, JPEG/PNG parsing, embedding, **terms on their own page**, no empty page, options |
| `email.test.ts` | Resend payload, the **"Illegal invocation" regression**, error detail handling |
| `migrations.test.ts` | idempotent statements; **repairing a database with no defaults** (reproduces a real production failure) |
| `bench.test.ts` | CPU-budget timings (PDF/XLSX/password) |
| `tests/web/forms.test.cjs` | components rendered with a fake API (client editor, builder, directory) + **link-integrity** + **API-path** guard tests |
| `tests/web/kdf.test.cjs` | key-derivation vector shared with the backend |

## 4. Security tests specifically
Unauthenticated access · cross-user access (read, write, delete, send, generate) · malformed IDs · forged/expired/`alg:none` tokens · CSRF (wrong origin / missing header) · SQL-injection input · oversized body/upload · fake & SVG & executable uploads · rate limiting · account lock · reset-link reuse · token type confusion (reset token as access token) · **every route requires auth unless allow-listed**.

## 5. "Regression tests born from real bugs" (great interview stories)
| Bug that happened | Test that now prevents it |
|---|---|
| Emails failed with "Illegal invocation" on Workers | `email.test.ts` emulates the runtime rule |
| Registration failed on the old database (missing defaults) → disguised as "email exists" | `migrations.test.ts` rebuilds a default-less DB; register only maps unique-violation to EMAIL_IN_USE |
| Lists showed "couldn't find that item" (API path got a trailing slash) | worker trailing-slash test + web `API paths` guard |
| "Preview & generate" 404 (link to removed route) | web link-integrity test |
| Flaky rate-limit tests at minute boundaries | tests send enough requests that one window must exceed the limit |

## 6. Running
```powershell
npm test                       # worker + web
npm run test:worker            # backend only (vitest)
npm run test:web               # frontend (node:test)
npm run typecheck ; npm run lint:web ; npm run build:web
npm run check:secrets ; npm run audit:prod
```

## 7. What is not automated
No Playwright/browser E2E suite. The full flow was verified manually in a real browser (register → search → settings → builder defaults → password change → downloads → email) and the PDFs were rendered with an independent tool and inspected.

## 8. CI (`.github/workflows/ci.yml`)
install → typecheck → lint → worker tests → web tests → **secret scan** → `npm audit` → web build → Worker **bundle dry-run** (proves it fits the 3 MB limit).

## 9. Interview angle
Explain *why PGlite* (real SQL semantics without infrastructure), *what a regression test is*, and tell one bug story end-to-end: symptom → root cause → fix → test.

## Update 2026-12-01
Totals: **118 worker tests** (9 files: api, admin, xlsx, pdfwriter, …) and **13 web tests**. New: `admin.test.ts` (signup modes, invites, caps, disable/delete, 404 for non-admins), `xlsx.test.ts` (XML validity of every part), delete/cascade/force/quota/bulk tests, PDF option tests, custom-origin tests (they need `https://app.test` in `ALLOWED_ORIGINS`). `vitest.config.ts` + `global-setup.ts` regenerate `migrations.generated.ts` first so tests never run on a stale bundle.
