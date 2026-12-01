# Compliance with the original build prompt (`prompt.md`)

*Status as of 2026-12.* Legend: ✅ done and tested · 🟡 done differently / partly · ❌ not done.

## How it was verified
- **92 automated tests** (79 backend against real Postgres semantics, 13 frontend), typecheck, lint, production build, Worker bundle dry-run, `npm audit` (0 findings), secret scan.
- The **real UI driven in a browser** against the real API: register, strength meter, sign-in error, session across reload, builder defaults, search + chips, clients, settings tabs, password change, dashboard, PDF/Excel/email.
- PDFs **rendered with an independent tool** and inspected (1-page, 2-page with terms page, 6-page).
- **Live checks** on the deployed Worker and site: health, deny-by-default probes, migration auto-applied, login through the Render rewrite, email delivered.

## Requirement matrix
| Area | Status | Notes |
|---|---|---|
| Accounts, login/logout, refresh rotation, forgot/reset, email-verification flow | ✅ | registration doesn't *require* verification |
| Change password, sign out everywhere, activity log, data export, account deletion | ✅ | beyond the prompt |
| Profile, social platforms/profiles, custom platforms, services, packages, clients | ✅ | starter services per platform |
| Quotation builder, autosave, duplicate, history, status transitions, numbering styles | ✅ | `Viewed` needs public links (future) |
| Pricing engine (server-authoritative, decimal-safe, documented) | ✅ | BigInt cents |
| PDF (A4, branding, tables, pagination, totals, terms page, page numbers) | 🟡 | Latin-1 only; no platform icons; alpha-PNG/WebP not embedded (browser converts to JPEG) |
| Excel (4 sheets, formulas, formats, print setup, injection guard) | 🟡 | no logo image |
| Email with attachments, idempotency, delivery records, templates | ✅ | no auto-retry/bounce webhooks |
| Upload security | ✅ | type, signature, size, random names, SVG rejected |
| Audit logging | ✅ | auth, profile, clients, services, packages, quotations, email, export, deletion |
| Rate limiting, CORS, CSRF, headers, safe errors, request ids | ✅ | per-user limiter is per-instance |
| Deny-by-default authorization, tenant isolation, IDOR tests | ✅ | route enumeration test |
| Optional bot protection (Turnstile) | ✅ | off until keys are set |
| Secret scanning, dependency audit, Dependabot | ✅ | CI |
| Health endpoints, structured safe logging | ✅ | |
| Soft deletion | ✅ | |
| Dashboard with filtering/search | ✅ | KPIs, win rate, trend, search+sort+filter |
| Optimistic concurrency | ❌ | drafts are last-write-wins by design (see decisions D13) |
| 2FA/MFA | ❌ | next security feature |
| Frontend stack (Tailwind, shadcn/ui, React Hook Form, TanStack Query) | ❌ | custom React + CSS; server validates with Zod |
| Backend stack (ASP.NET Core, EF Core) | 🟡 | replaced by Workers + Hono + Neon to run free 24×7 (old code in `legacy/`) |
| Monorepo packages `shared`, `validation`, `document-generation` | 🟡 | logic lives in `apps/worker/src` |
| Docker | ❌ | not applicable to Workers/static hosting |
| CI | ✅ | typecheck, lint, tests, secret scan, audit, build, bundle check |
| Browser E2E suite (Playwright) | ❌ | API-level E2E test + manual browser verification |
| Brain documentation | ✅ | rewritten for beginners + interviews (34 files, links verified) |

## Why some items differ
The prompt's default stack (ASP.NET + EF) cannot run on Cloudflare's free Workers, and free container hosts sleep — so the **requirement "free, 24×7"** won over the default stack. Every deviation is a recorded decision in [decisions](decisions.md).
