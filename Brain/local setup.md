# Local setup

Prerequisites: Node 20+, a free Neon database (or any Postgres reachable by the Neon HTTP driver).

```powershell
npm install
copy apps\worker\.dev.vars.example apps\worker\.dev.vars     # set DATABASE_URL, JWT_KEY
npm run db:migrate
npm run dev        # Worker http://localhost:8787 (wrangler, real Neon DB), web http://localhost:3000
```
Account emails (reset/verify) and quotation sending need `RESEND_API_KEY` / `RESEND_FROM`; without them those calls report a failed delivery.
Logo uploads use a local KV simulation under `apps/worker/.wrangler`.

Tests need no database or network: `npm test` (PGlite runs real Postgres in-process).

Common issues: *401 after login* — cookies are `Secure`; keep `AUTH_SECURE_COOKIES=false` in `.dev.vars` for http. *CORS/403* — `ALLOWED_ORIGINS` must equal the exact web origin. *Port in use* — stop the previous `npm run dev`.

## Offline mode (no accounts needed)
`npm run dev:local --workspace=@quotevoice/worker` starts the real API on an in-process PostgreSQL (PGlite) with in-memory logo storage and a console email provider, at http://localhost:8787. Start the site with `NEXT_PUBLIC_API_URL=http://localhost:8787/api/v1` (PowerShell: `$env:NEXT_PUBLIC_API_URL="http://localhost:8787/api/v1"; npm run dev --workspace=@quotevoice/web`). Data is lost when it stops.
