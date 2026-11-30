# Deployment: Cloudflare Workers (API) + Render Static Site (frontend), free tier

```
Browser ──► Render Static Site (apps/web/out)      always on, CDN, no sleep
              │  /api/*  (rewrite)
              ▼
           Cloudflare Worker (apps/worker)          always on, no cold start
              ├─► Neon Postgres (free)              scales to zero, wakes in ~1 s
              ├─► Workers KV (logos, free)
              └─► Resend (email, free 100/day)
```

Everything below is free and needs no card **except** that Cloudflare, Neon, Render and Resend each need an account.
Only the Worker's 10 ms CPU limit shapes the design (see [decisions](decisions.md)).

## 0. Prerequisites
Node 20+, `npm install` at the repo root. Log in once: `npx wrangler login`.

## 1. Database (Neon)
1. Create a Neon project, copy the **pooled** connection string.
2. Apply the schema (idempotent; also safe on the database the old .NET API created):
   ```powershell
   $env:DATABASE_URL = "postgresql://...-pooler...neon.tech/neondb?sslmode=require"
   npm run db:migrate
   ```
   Accounts created by the old .NET API cannot sign in (different password scheme): use *Forgot password* once.

## 2. Worker (API)
```powershell
cd apps/worker
npx wrangler kv namespace create FILES      # paste the printed id into wrangler.toml
npx wrangler secret put DATABASE_URL        # Neon pooled URL
npx wrangler secret put JWT_KEY             # 48+ random bytes: node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
npx wrangler secret put RESEND_API_KEY      # optional until you send email
npx wrangler secret put RESEND_FROM         # e.g.  QuoteVoice <quotes@your-verified-domain.com>
```
Edit `[vars]` in `wrangler.toml`: set `ALLOWED_ORIGINS` and `WEB_ORIGIN` to your Render URL (you can set a placeholder now and redeploy after step 3). Then:
```powershell
npm run deploy:worker
```
Note the URL `https://quotevoice-api.<subdomain>.workers.dev`. Check `https://…workers.dev/health/live` and `/health/ready`.

## 3. Frontend (Render Static Site)
1. Put `YOUR-SUBDOMAIN` in `render.yaml` (the rewrite destination) and push the repo to GitHub.
2. Render → New → Blueprint → select the repo. (Or create a Static Site manually: build `npm ci && npm run build:web`, publish dir `apps/web/out`, and add rewrite `/api/*` → `https://quotevoice-api.<subdomain>.workers.dev/api/*` plus the headers in `render.yaml`.)
3. Copy the Render URL into the Worker's `ALLOWED_ORIGINS` / `WEB_ORIGIN` and run `npm run deploy:worker` again.

### If sign-in does not persist (cookies through the rewrite)
Render documents rewrites to public URLs but not cookie forwarding. If login succeeds but the next request is 401, use one of:
- **Same-site custom domain (recommended):** put the site on `app.example.com` and the Worker on `api.example.com` (Cloudflare → Workers → Custom domain; needs the domain on Cloudflare DNS). Set `AUTH_SAME_SITE = "Lax"`, `ALLOWED_ORIGINS`/`WEB_ORIGIN` to `https://app.example.com`, and the Render env var `NEXT_PUBLIC_API_URL=https://api.example.com/api/v1` (then rebuild). Remove the rewrite and set CSP `connect-src` to include the API origin.
- **Cross-site without a domain:** `AUTH_SAME_SITE = "None"`, `NEXT_PUBLIC_API_URL=https://quotevoice-api.<subdomain>.workers.dev/api/v1`. Browsers that block third-party cookies (Safari, some Chrome settings) will not work; not recommended.

## 4. Verify
Register → settings → add a service → client → quotation → download PDF and Excel → send to yourself. Check `GET /health/ready`.

## 24×7 uptime notes
- Render static sites and Workers do not sleep. The Worker has no cold start of note.
- Neon free compute suspends after ~5 minutes idle and resumes on the next query (about one second). **Do not ping the database on a timer**: that keeps compute awake all month and exhausts the free compute hours. `/health/live` never touches the database and is safe for an external monitor (UptimeRobot, Better Stack).
- Free limits: Workers 100,000 requests/day and 10 ms CPU per request; KV 1,000 writes/day; Resend 100 emails/day; Neon 0.5 GB.

## Rollback
`npx wrangler rollback` (Worker) and Render → Deploys → Rollback (frontend). Schema changes are forward-only and additive.
