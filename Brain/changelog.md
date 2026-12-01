# Changelog

## 0.1.0

Initial QuoteVoice foundation: auth/session rotation, scoped client/deliverable/quotation API, pricing engine, documents, email boundary, responsive dashboard, Docker, CI, and engineering documentation.


## 2026-11 — Free-tier re-platform
API ported from ASP.NET Core to a Cloudflare Worker (Hono, Neon, KV, Resend); frontend converted to a static export for Render; client-side password key stretching; own PDF/XLSX writers; Postgres-backed rate limiting; CI updated; old stack moved to `legacy/`.
- Fixed registration on databases created by EF Core (missing column defaults, migration `0002`); duplicate-email error is now specific and no longer masks other failures.
- Starter services per platform; signed-in rate limit; equal-height party cards in the PDF; offline `dev:local` server (PGlite).

## 2026-12 — Search, settings, security hardening, Brain rewrite
**Fixed**
- Lists (quotations/clients) showed "couldn't find that item": API paths had trailing slashes → Worker tolerates them, guard tests added.
- PDF: terms, payment terms, payment details and notes always start on their own page; cards equal height.
- "Preview & generate" 404 (stale link) and Resend "Illegal invocation" (email never sent).
- Registration on databases created by the old .NET app (missing defaults) and the misleading "email exists" message.

**Added**
- Visible **Search** button, status chips, sort, per-row totals, Duplicate and **CSV export** on Quotations; search/sort/counts on Clients.
- Settings: **Quotation defaults** (tax, validity, notes, sequential numbering), **PDF & documents**, **Email templates**, **Account & security** (change password, sign out everywhere, activity, data export, delete account).
- Dashboard: won value, win rate, pipeline, expiring soon, 6-month chart.
- "Developed by Hritik" credit with a configurable LinkedIn link.
- Automatic database migrations (`ensureSchema`), offline dev server.

**Security**
- Deny-by-default routing (all routes enumerated in a test), API CSP, optional Turnstile, breached-password check + strength meter, per-user rate limit, secret scanner in CI, Dependabot, Next.js upgraded (0 audit findings).

**Docs**
- Brain rewritten for beginners and interviews (glossary, code tours, authentication, scaling, interview Q&A).

