# Deployment — from your laptop to live (free tier, always on)

```
Browser ──► Render Static Site (apps/web/out)       always on, CDN, no sleep
              │  /api/*  (rewrite)
              ▼
           Cloudflare Worker (apps/worker)           always on, no cold start
              ├─► Neon Postgres (free)               sleeps when idle, wakes in ~1 s
              ├─► Workers KV (logos, free)
              └─► Resend (email, free 100/day)
```
**Current live addresses:** site `https://quotevoice.onrender.com` · API `https://quotevoice-api.hrithikwebsoultions.workers.dev`.

## Part A — One-time setup

### A1. Push the code to GitHub
```powershell
cd D:\cdvs_DEV\quotevoice
git remote -v          # should show your GitHub repo
git push
```

### A2. Database (Neon)
1. Create a Neon project → **Connect** → tick **Connection pooling** → copy the string.
2. Nothing to run: the Worker creates/updates tables itself on first use (**auto-migration**).
   *(Optional manual run: `set DATABASE_URL=…` then `npm run db:migrate`.)*

### A3. Worker (API)
```powershell
cd apps\worker
npx wrangler login
npx wrangler kv namespace create FILES      # paste the printed id into wrangler.toml
```
Set secrets. **Use the pipe method** — the interactive prompt can silently save an empty value on Windows:
```bat
set "DATABASE_URL=postgresql://…pooler…/neondb?sslmode=require"
node -e "process.stdout.write(process.env.DATABASE_URL)" | npx wrangler secret put DATABASE_URL

node -e "process.stdout.write(require('crypto').randomBytes(64).toString('base64url'))" | npx wrangler secret put JWT_KEY

set "RESEND_API_KEY=re_…"
node -e "process.stdout.write(process.env.RESEND_API_KEY)" | npx wrangler secret put RESEND_API_KEY
set "RESEND_FROM=QuoteVoice <quotes@your-verified-domain.com>"
node -e "process.stdout.write(process.env.RESEND_FROM)" | npx wrangler secret put RESEND_FROM
```
(Quotes around the whole `set "…"` are required because `< >` are special in `cmd`.)

Edit `[vars]` in `wrangler.toml`: `ALLOWED_ORIGINS` and `WEB_ORIGIN` = your Render URL (no trailing slash). Then:
```powershell
npm run deploy:worker      # runs embed-migrations, then wrangler deploy
```
Check `…workers.dev/health/live` and `/health/ready` → `{"status":"ok"}`.

### A4. Frontend (Render)
1. In `render.yaml` set the rewrite `destination` to `https://<your-worker>.workers.dev/api/*` (already done for this project).
2. Render → **New → Blueprint** → pick the repo → **Apply**. (Manual alternative: Static Site, build `npm ci && npm run build:web`, publish `apps/web/out`, rewrite `/api/*`, add the headers.)
3. Every later `git push` redeploys the site automatically.

## Part B — Everyday deploys
| Change | Do |
|---|---|
| Frontend only | `git push` (Render rebuilds, ~3 min) |
| Backend only | `npm run deploy:worker` (seconds) |
| Database change | add a `migrations/000N_*.sql`, then deploy the Worker — it applies itself |
| Both | deploy the Worker first, then push the frontend (the API stays backward compatible) |

**Optional auto-deploy of the Worker:** Cloudflare dashboard → Workers → `quotevoice-api` → Settings → Builds → connect GitHub (build `npm ci`, deploy `npm run deploy:worker`).

## Part C — After deploying: verify
1. Register → reload (still signed in?) → add client/service → quotation → **Download PDF & Excel** → send to yourself.
2. `npx wrangler tail quotevoice-api` shows no errors / no "exceeded CPU".
3. Anonymous probe: `GET /api/v1/account/export` → **401**.

## Part D — Optional switches
| Feature | How |
|---|---|
| **Turnstile bot check** | Cloudflare → Turnstile → add widget → `wrangler secret put TURNSTILE_SECRET` + Render env `NEXT_PUBLIC_TURNSTILE_SITE_KEY` → redeploy site |
| **LinkedIn link in the top bar** | Render env `NEXT_PUBLIC_DEVELOPER_LINKEDIN=https://www.linkedin.com/in/…` (or edit `apps/web/lib/brand.ts`) → redeploy site |
| **Custom domain** | see below |

### If login does not persist (cookie through the rewrite)
Render documents rewrites to public URLs but not cookie forwarding. If login succeeds but the next request is 401 (it worked in our tests): use a **same-site custom domain** — site on `app.example.com`, Worker on `api.example.com`, set `AUTH_SAME_SITE="Lax"`, `ALLOWED_ORIGINS`/`WEB_ORIGIN` to the site, and build with `NEXT_PUBLIC_API_URL=https://api.example.com/api/v1`.

## Part E — Rollback
`npx wrangler rollback` (Worker) · Render → Deploys → Rollback (site). Migrations are additive so old code keeps working.

## Free-tier uptime notes
- Render static + Workers never sleep. Neon sleeps after ~5 min idle and wakes in ~1 s on the next query.
- **Never ping `/health/ready` on a timer** (wakes Neon). Use `/health/live` for monitors (no DB).
- Limits: Workers 100k req/day · KV 1,000 writes/day · Resend 100 emails/day · Neon 0.5 GB.

## Common deployment mistakes (all happened once)
| Mistake | Symptom | Fix |
|---|---|---|
| KV id left as placeholder | `KV namespace … is not valid` on deploy | `wrangler kv namespace list` → paste id |
| `JWT_KEY` too short/empty | every route `INTERNAL_ERROR` | set a 64-byte key by pipe |
| `DATABASE_URL` saved empty | `/health/ready` 503, log "not a valid URL" | set by pipe |
| `ALLOWED_ORIGINS` wrong | 403 "could not be verified" | exact origin, no trailing slash |
| Resend recipient `example.com` | 422 | use a real address |

## Part F — Custom domain on Render (`quotevoice.codersvoice.me`)
The API already accepts the domain (`ALLOWED_ORIGINS` in `wrangler.toml` includes both spellings; deploy the Worker once so it is live).
1. Render → your static site → **Settings → Custom Domains → Add** `quotevoice.codersvoice.me`.
2. At your DNS provider add a **CNAME**: name `quotevoice`, value `quotevoice.onrender.com` (Render shows the exact target). Wait for "Verified" and the free TLS certificate.
3. Change `WEB_ORIGIN` in `wrangler.toml` to the new origin so email links (reset, verify) point to it, then `npm run deploy:worker`.
4. Nothing else changes: the browser still calls `/api/*` on the **same site**, Render rewrites to the Worker, so cookies stay **first-party** (`SameSite=Strict` keeps working). Users sign in again on the new domain (cookies are per host).
5. The other spelling (`qoutevoice…`) works the same if you choose it.

Secret to set once for the new admin console: `echo you@example.com | npx wrangler secret put ADMIN_EMAILS`. Migration `0004` applies automatically on the first request.

### Part F addendum — both `codersvoice.me` and `codersvoice.in`
- **CORS/CSRF:** `ALLOWED_ORIGINS` in `apps/worker/wrangler.toml` lists `quotevoice.` and `qoutevoice.` on both `.me` and `.in` (plus the Render URL). Redeploy the Worker once (`npm run deploy` in `apps/worker`); a test (`test/origins.test.ts`) guards the list. E-mailed links use whichever allowed origin the user is on.
- **Render:** add each domain under Settings → Custom Domains and create the DNS records Render shows (CNAME to the `onrender.com` host). The `/api/*` rewrite works on every domain, so cookies stay first-party.
- **SEO files:** `apps/web/public/robots.txt` (only `/`, `/login/`, `/register/` indexable; private pages disallowed) and `sitemap.xml` use `https://quotevoice.codersvoice.me` as the preferred address. To prefer `.in` instead, edit those two files and set `NEXT_PUBLIC_SITE_URL` at build time.
