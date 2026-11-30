# Decisions

## D1. Cloudflare Worker API instead of ASP.NET Core (2026-11)
.NET cannot run on Workers, and every always-on free container host sleeps. A Worker is always on, has no meaningful cold start and is free. The API was ported route-for-route (same URLs, JSON shapes, status codes) to `apps/worker`; the old code is in `legacy/`.

## D2. Frontend as a static export on Render
Render web services sleep after 15 minutes on the free plan; Static Sites never do. The Next proxy route was removed; `/api/*` is rewritten to the Worker so cookies stay first-party. The dynamic `/quotations/[id]` page became `/quotations/view/?id=`.

## D3. Keep Neon Postgres
The existing schema and data stay valid. The Neon HTTP driver works inside Workers; multi-statement writes use one transactional batch round trip. Table names are unchanged (`Users`, `Quotations`, …); `RateLimits` and `Position` columns were added.

## D4. 10 ms CPU budget shapes three components
| Concern | Free-plan-safe choice | Measured (Node, warm) |
|---|---|---|
| Passwords | Browser runs PBKDF2-SHA256 ×600,000; Worker stores salted SHA-256 of the derived key | hash+verify ≈ 2.5 ms (server PBKDF2 ×100k ≈ 300 ms) |
| PDF | Own writer, core fonts, JPEG/simple-PNG passthrough | ≈ 5 ms (pdf-lib ≈ 60 ms) |
| XLSX | Own OOXML writer, inline strings, uncompressed zip | ≈ 5 ms |

Consequences: the API never sees passwords (it validates a 43-char derived key, so password length policy is enforced in the browser only); direct API clients must derive the key (`apps/web/lib/kdf.ts`); logos are flattened to ≤512 px opaque JPEG in the browser; alpha PNG / WebP logos are stored but not embedded in PDFs. Timings were measured on a developer machine, not on Cloudflare: confirm in `wrangler tail` that no request logs "exceeded CPU".

## D5. Rate limiting in Postgres
Isolates share no memory, so counters live in `RateLimits` (fixed window). Login/register/reset are limited per IP and per email, plus an 8-failure 15-minute account lock.

## D6. Neon must be allowed to sleep
The cron trigger runs once a day only. Pinging the DB every few minutes would consume the 100 free compute-hours in about two weeks.
