# Prompt compliance audit — 2026-10-09

This audit compares `prompt.md` to the codebase before the remediation work below. It is intentionally candid; documentation claims are not treated as implementation evidence.

## Working, but incomplete

| Requirement | Evidence | Audit result |
|---|---|---|
| Cookie-bound JWT access plus rotated hashed refresh sessions | `Application/AuthService.cs`, `AuthController.cs` | Implemented: access and refresh tokens remain HttpOnly, sessions are checked on every request, logout/reuse invalidation are covered by API tests. |
| Tenant isolation | `ClientsController`, `DeliverablesController`, `QuotationsController` | Partial: implemented routes scope to user ID, but coverage is limited to existing controllers. |
| Decimal pricing | `Application/PricingService.cs` | Implemented for items/packages/discount/tax/adjustment. |
| PDF/XLSX | `Application/DocumentServices.cs` | Implemented: branded PDF, server-verified totals, formula-backed XLSX sheets, safe spreadsheet text handling, and a rendered-PDF visual QA pass. |
| Resend email | `Application/DocumentServices.cs` | Implemented as a provider adapter with local and provider idempotency. |

## Missing or placeholder at audit time

| Prompt area | Code-level finding | Remediation priority |
|---|---|---|
| Dashboard | Guided setup, live metrics, recent work and clear next actions. | Complete slice |
| Quotation builder | Persisted client/catalog/package selectors, inline setup, pricing preview, save/edit/duplicate/status/send/download flows. | Complete slice |
| Clients, packages and services | List/search/create/edit/archive controls, tenant scoping and focused HTTP/component tests. | Complete slice |
| Settings/profile | Structured sections for business defaults, services, social platforms/profiles, account security and logo uploads. | Complete slice |
| Password reset/verification | Single-use, hashed email tokens, session invalidation and Resend-backed delivery. | Complete slice |
| Upload storage | `IFileStorage` boundary, Neon Object Storage S3 uploads with server-only credentials, content-signature/type/size validation, owner-scoped URLs and audit records. | Complete slice; create the public-read `quotevoice-assets` Neon bucket and set the returned AWS values before enabling uploads in production. |
| Tests | 12 API integration/unit tests plus 10 web interaction/proxy tests, a CI workflow, and an isolated production web build. | Complete slice; no full browser E2E runner is installed. |
| Frontend stack | Accessible custom React components and CSS are used. The requested Tailwind/shadcn/RHF/Zod/TanStack Query libraries are not used. | Deliberate implementation variance; user-facing requirements are covered, but this is not a literal library-stack match. |

## Delivery standard

Features are marked complete only after their API, persisted data model/migration, usable UI, user scoping, validation, and focused tests exist. This audit will be updated as each vertical slice is delivered.

## Verification after remediation

Verified on 2026-10-09: .NET build succeeds; API regression report is 12/12 passing; browser-facing tests are 10/10 passing; the isolated Next production build completes; and a generated quotation PDF was rendered and inspected. Run `npm run dev` to launch the synchronized local API and web app. Production deployment still requires Neon Postgres/Object Storage, Resend and HTTPS environment values.
