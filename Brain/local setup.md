# Local setup — run it on your computer

**Prerequisites:** Node.js 20+ and Git. That's it for offline mode.

## Option 1 — Offline mode (easiest, no accounts)
Runs the **real API** on an in-memory PostgreSQL. Data disappears when you stop it. Perfect for learning and demos.

Terminal 1 (API on port 8787):
```powershell
cd D:\cdvs_DEV\quotevoice
npm install
npm run dev:local --workspace=@quotevoice/worker
```
Terminal 2 (website on port 3000):
```powershell
$env:NEXT_PUBLIC_API_URL = "http://localhost:8787/api/v1"
npm run dev --workspace=@quotevoice/web
```
Open http://localhost:3000 → Register. Emails are **printed in Terminal 1** (nothing is actually sent).

## Option 2 — Real Neon database
```powershell
copy apps\worker\.dev.vars.example apps\worker\.dev.vars     # fill DATABASE_URL and JWT_KEY
npm run dev                                                  # starts wrangler dev (API) + next dev (web)
```
Tables are created automatically on the first request.

## Useful commands
| Command | What it does |
|---|---|
| `npm test` | all tests (92) |
| `npm run typecheck` | TypeScript check (web + worker) |
| `npm run lint:web` | ESLint |
| `npm run build:web` | production static build → `apps/web/out` |
| `npm run check:secrets` | scan tracked files for credentials |
| `npm run audit:prod` | dependency vulnerabilities |
| `npm run db:migrate` | optional manual migrations (`DATABASE_URL` required) |

## Common problems
| Problem | Fix |
|---|---|
| `Port 8787/3000 already in use` | stop the old process: PowerShell `Get-NetTCPConnection -LocalPort 8787` → `Stop-Process -Id <pid>` |
| Login works but you're bounced | locally keep `AUTH_SECURE_COOKIES=false` (http) |
| 403 "could not be verified" | `ALLOWED_ORIGINS` must equal the exact web origin (`http://localhost:3000`) |
| Page shows nothing at first | first `next dev` compile of a page takes ~10 s |
| `Cannot find module next/…` in tests | run `npm install` at the repo root |
| Windows: `The syntax of the command is incorrect` | in `cmd`, quote values containing `< >`; in PowerShell use `$env:NAME="…"` |

## Folder you will edit most
`apps/worker/src/routes/*.ts` (backend) and `apps/web/app/**` + `apps/web/components/**` (frontend).
