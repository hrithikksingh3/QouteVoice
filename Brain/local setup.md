# Local setup

Prerequisites: Node 20+, a free Neon database (or any Postgres reachable by the Neon HTTP driver).

```powershell
npm install
copy apps\worker\.dev.vars.example apps\worker\.dev.vars     # set DATABASE_URL, JWT_KEY
npm run db:migrate
npm run dev        # Worker http://localhost:8787, web http://localhost:3000
```
Account emails (reset/verify) and quotation sending need `RESEND_API_KEY` / `RESEND_FROM`; without them those calls report a failed delivery.
Logo uploads use a local KV simulation under `apps/worker/.wrangler`.

Tests need no database or network: `npm test` (PGlite runs real Postgres in-process).

Common issues: *401 after login* — cookies are `Secure`; keep `AUTH_SECURE_COOKIES=false` in `.dev.vars` for http. *CORS/403* — `ALLOWED_ORIGINS` must equal the exact web origin. *Port in use* — stop the previous `npm run dev`.
