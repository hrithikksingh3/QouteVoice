# Changelog

## 0.1.0

Initial QuoteVoice foundation: auth/session rotation, scoped client/deliverable/quotation API, pricing engine, documents, email boundary, responsive dashboard, Docker, CI, and engineering documentation.


## 2026-11 — Free-tier re-platform
API ported from ASP.NET Core to a Cloudflare Worker (Hono, Neon, KV, Resend); frontend converted to a static export for Render; client-side password key stretching; own PDF/XLSX writers; Postgres-backed rate limiting; CI updated; old stack moved to `legacy/`.
- Fixed registration on databases created by EF Core (missing column defaults, migration `0002`); duplicate-email error is now specific and no longer masks other failures.
- Starter services per platform; signed-in rate limit; equal-height party cards in the PDF; offline `dev:local` server (PGlite).
