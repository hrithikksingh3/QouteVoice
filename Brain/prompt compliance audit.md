# Compliance with `prompt.md` (updated 2026-11-30)

Legend: ✅ done and tested · 🟡 done differently / partly · ❌ not done

## Verified by running it
- 59 Worker tests (real PostgreSQL via PGlite), 11 web tests, typecheck, lint, production build, Worker bundle dry-run.
- The real UI driven in a browser against the real API: register, sign-in error, cookie persistence across reload, settings, dashboard, quotation builder (autosave + server pricing), view page, PDF and Excel downloads, clients, packages, quotations list, platforms/profiles, logo upload, email send with idempotent retry.
- Generated PDFs rendered with an independent engine and inspected (1-page and 6-page documents, logo, brand colour).
- Live: Worker health, protected routes, rewrite from Render, security headers.

## Requirements
| Area | Status | Notes |
|---|---|---|
| Accounts, login, logout, refresh rotation, reset, email-verification flow | ✅ | Registration does not *require* verification |
| Profile, social profiles, custom platforms, services, packages, clients | ✅ | Starter services per platform added |
| Quotation builder, autosave, duplicate, history, status transitions | ✅ | `Viewed` is reachable only once public links exist (future) |
| Pricing engine (server-authoritative, decimal-safe, documented) | ✅ | BigInt minor units |
| PDF (A4, branding, tables, pagination, totals, terms, page numbers) | 🟡 | Latin-1 only (no Devanagari/emoji); no platform icons; alpha-PNG/WebP logos not embedded |
| Excel (4 sheets, formulas, formats, freeze panes, print setup, formula-injection guard) | 🟡 | No logo image in the workbook |
| Email with attachments, idempotency, delivery records | ✅ | No automatic retry or bounce webhooks |
| Logo upload security | ✅ | Type, signature, size, generated names, SVG rejected |
| Audit log | ✅ | Registration, login, profile, client, service, package, quotation lifecycle, email |
| Rate limiting, CORS, CSRF, headers, safe errors, request ids | ✅ | Authenticated limiter is per-isolate best effort |
| Health endpoints | ✅ | `/health/live`, `/health/ready` |
| Soft deletion | ✅ | |
| Optimistic concurrency | ❌ | Draft saves are last-write-wins by design |
| Frontend stack (Tailwind, shadcn/ui, React Hook Form, Zod, TanStack Query) | ❌ | Custom React + CSS; server validates with Zod |
| Backend stack (ASP.NET Core, EF Core) | 🟡 | Replaced by Workers + Hono + Neon to run free 24×7; old code in `legacy/` |
| Monorepo packages `shared`, `validation`, `document-generation` | 🟡 | Logic lives in `apps/worker/src`; `packages/shared` is unused |
| Docker | ❌ | Not applicable to Workers/static hosting (old files in `legacy/`) |
| CI (install, lint, typecheck, test, build, audit) | ✅ | |
| Brain documentation | 🟡 | Core documents are accurate; some (admin guide, contributing, privacy, data retention) are brief |
| Browser E2E suite (Playwright) | ❌ | The prompt's sequence is covered by an API-level E2E test and by manual browser runs |
| Live verification of Neon/Resend/Render end to end | 🟡 | Worker + database health verified live; migration `0002` and Resend secrets must be applied by the owner |
