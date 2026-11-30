# QuoteVoice

Creator-first quotation SaaS: clients, deliverables, packages, quotations, PDF/XLSX export and email delivery.
Runs entirely on free tiers: **Cloudflare Workers** (API) + **Render Static Site** (frontend) + Neon Postgres, Workers KV and Resend.

| Part | Tech | Where |
|---|---|---|
| `apps/web` | Next.js (static export), TypeScript | Render Static Site |
| `apps/worker` | Hono + Zod on Cloudflare Workers | Cloudflare (free) |
| Database | PostgreSQL (`apps/worker/migrations`) | Neon (free) |
| Logos | Workers KV | Cloudflare (free) |
| Email | Resend | free tier |
| `legacy/` | The previous ASP.NET Core API, kept for reference only | not deployed |

## Local development
```powershell
npm install
copy apps\worker\.dev.vars.example apps\worker\.dev.vars   # fill DATABASE_URL and JWT_KEY
npm run db:migrate                                          # needs DATABASE_URL (env var or .dev.vars)
npm run dev                                                 # API :8787 + web :3000
```

## Checks
```powershell
npm run typecheck; npm run lint:web; npm test; npm run build:web
```
`npm test` runs 55 Worker tests against a real in-process PostgreSQL (PGlite) plus the web tests.

## Deploy
See [Brain/deploy.md](Brain/deploy.md): `npm run db:migrate`, `npm run deploy:worker`, then create the Render Blueprint from `render.yaml`.

## Free-tier design constraints
- The Workers free plan allows ~10 ms CPU per request, so: password key-stretching runs in the browser, the PDF is produced by a small purpose-built writer (core Helvetica fonts, JPEG / opaque-PNG logos), and the XLSX by a minimal OOXML writer. Details in [Brain/decisions.md](Brain/decisions.md).
- PDFs use Latin-1 text; characters outside it (e.g. Devanagari) print as `?` in the PDF (Excel is unaffected).

See [Brain/README.md](Brain/README.md) for architecture, security, operations and design documentation.
