# Backend code tour — `apps/worker` file by file

About **2,300 lines** of TypeScript. Read in this order. Each entry says *what it is*, *why it exists*, and *the one thing to remember*.

## Entry points
| File | What it does | Remember |
|---|---|---|
| `src/index.ts` | Exports the Worker: `fetch` (every HTTP request) and `scheduled` (a **daily** clean-up cron). | The cron is daily on purpose — pinging the DB every few minutes would burn Neon's free compute hours. |
| `src/app.ts` | Builds the Hono app: the **middleware chain**, health routes, mounts route files, global error handler. | Order matters (see below). `PUBLIC_ROUTES` is the *only* list of un-authenticated routes. |
| `src/env.ts` | TypeScript types for settings/secrets (`Env`) and the pluggable parts (`Deps`: db, files, email, verifyHuman). | Tests inject fakes through `env.__deps`. |

### The middleware chain in `app.ts` (top to bottom)
1. **Config check** — if `JWT_KEY` is missing/short → generic 500 + log. (This once caused the "everything is INTERNAL_ERROR" incident.)
2. Builds **deps** (Neon db, KV storage, Resend email) and calls **`ensureSchema`** (auto-migration, once per instance).
3. **Security headers** on every response (`nosniff`, `X-Frame-Options: DENY`, HSTS, strict CSP `default-src 'none'`, Permissions-Policy, `no-store`).
4. **Body-size limit** (2 MB) using `Content-Length`.
5. **CORS** — only origins in `ALLOWED_ORIGINS`, credentials allowed.
6. **CSRF guard** — any write needs header `X-QuoteVoice-Request: 1` **and** an allowed `Origin`.
7. **Deny-by-default auth** — every `/api/v1/*` path requires a valid session *unless* it matches `PUBLIC_ROUTES`.
8. The route files.

## Shared building blocks
| File | What it does | Remember |
|---|---|---|
| `src/http.ts` | `requireAuth` (verify JWT cookie + check session in DB + per-user limiter), `body()` (parse+validate with Zod), `uuidParam()`, `rateLimit()` (DB fixed window), `requireHuman()` (Turnstile), pagination + `LIKE` escaping. | A malformed id returns **404**, not 500. |
| `src/errors.ts` | `HttpError(status, code, message)` and helpers. | Throwing is how routes report problems. |
| `src/schemas.ts` | All **Zod** request schemas (register, client, profile, quotation, …). | Unknown fields are dropped (no mass-assignment). Optional settings stay `undefined` so old clients can't wipe them. |
| `src/security.ts` | JWT sign/verify (HMAC-SHA256 via WebCrypto), password hashing (`v2$salt$sha256`), constant-time compare, SHA-256, random tokens. | Hashing is *cheap* here because the expensive stretching happens in the browser. |
| `src/money.ts` | **The pricing engine** in BigInt cents. | Used by quotations, PDF, Excel, dashboard — one implementation. |
| `src/db.ts` | `Db` interface (`query`, `batch`), the Neon adapter, `insertMany`, `camelDeep` (PascalCase → camelCase JSON), status names, `auditQuery`. | `batch` = one transaction + one network round trip. |
| `src/schema.ts` | `ensureSchema`: applies pending SQL migrations itself. | Idempotent SQL, so racing instances are harmless. |
| `src/migrations.generated.ts` | Generated copy of `migrations/*.sql` (by `scripts/embed-migrations.mjs`). | Don't edit by hand. |
| `src/storage.ts` | `FileStorage` port + KV adapter: validate image (type + magic bytes + size), store with random id, read, delete by owner. | The client's file name is never used. |
| `src/email.ts` | `EmailService` port + Resend adapter. | `fetch` is wrapped — calling it as an object method throws "Illegal invocation" on Workers (real bug we hit). |
| `src/starter.ts` | The list of suggested services per platform. | Created inactive at rate 0. |

## Routes (`src/routes/`)
| File | Endpoints | Notes |
|---|---|---|
| `auth.ts` | register, login, refresh, logout, me, forgot/reset password, email verification | Rate limits per IP and per email; lockout after 8 failures; refresh token **rotation** is an atomic `UPDATE … RETURNING`. |
| `account.ts` | change password, logout-all, activity, export, delete | Delete requires password + typing `DELETE`; wipes data and KV logos; leaves an anonymous tombstone. |
| `catalog.ts` | profile (+logo), clients (+logo), deliverables (+starter), packages, platforms, social profiles | The "CRUD" file. Packages recompute value server-side. |
| `quotations.ts` | list/search/sort, calculate, create, update, status, delete, generate pdf/xlsx, send, duplicate, history | The heart of the product. |
| `dashboard.ts` | KPIs and 6-month trend | Totals computed from SQL sub-sums, then `totalsFromSubtotals`. |

## Documents (`src/documents/`)
| File | What it does |
|---|---|
| `pdf.ts` | **Layout**: header, party cards, scope table with pagination, summary, then terms/payment/notes on their own page(s), footer. |
| `pdfwriter.ts` | **Low-level PDF writer**: pages, text, rectangles, lines, JPEG/PNG embedding, xref table. ~150 lines, ~5 ms. |
| `fontMetrics.ts` | Generated Helvetica widths so text can be measured/wrapped without a font library. |
| `xlsx.ts` | Hand-built `.xlsx` (zip of XML) with formulas, formats, frozen header, print areas. |

## Tests (`test/`)
`api.test.ts` (end-to-end HTTP), `account.test.ts` (deny-by-default enumeration, password change, delete, numbering, lists), `money.test.ts`, `pdfwriter.test.ts`, `email.test.ts`, `migrations.test.ts`, `bench.test.ts` (CPU budget), `helpers.ts` (in-process Postgres + fakes).

## Dev helpers
- `dev/local-server.ts` — runs the *real* app in Node on an in-memory Postgres (PGlite): zero accounts needed.
- `scripts/migrate.mjs` — optional manual migration runner.
- `scripts/check-secrets.mjs` — fails CI if a credential is committed.

## How to add a feature (the recipe)
1. **Database:** new `migrations/000N_*.sql` (idempotent: `IF NOT EXISTS`). Run `npm run test` — `embed-migrations` regenerates the bundle.
2. **Schema:** add a Zod schema in `schemas.ts`.
3. **Route:** add the handler (always `WHERE "UserId" = $1`). Do *not* add it to `PUBLIC_ROUTES` unless it must be public.
4. **Test:** add an HTTP test in `test/`. The deny-by-default test automatically checks your new route is protected.
5. **Frontend:** call it via `api()` in `lib/api.ts` — never `fetch` directly.
