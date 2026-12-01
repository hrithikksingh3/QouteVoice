# Production checklist

Tick everything before telling real users about the app.

## Infrastructure
- [ ] Neon project created; pooled connection string copied
- [ ] Worker deployed; `/health/live` and `/health/ready` return `{"status":"ok"}`
- [ ] KV namespace id set in `wrangler.toml`
- [ ] Render site live; `render.yaml` rewrite points at the Worker
- [ ] `ALLOWED_ORIGINS` and `WEB_ORIGIN` equal the exact site origin (no trailing slash)

## Secrets
- [ ] `DATABASE_URL`, `JWT_KEY` (64 random bytes), `RESEND_API_KEY`, `RESEND_FROM` set **by pipe**, `/health/ready` verified
- [ ] No secret in git: `npm run check:secrets` clean; git history checked
- [ ] Old `.env` from the previous stack deleted; its credentials rotated

## Functionality (test on the live site)
- [ ] Register → **reload stays signed in**
- [ ] Settings saved (business, defaults, PDF options, email templates)
- [ ] Suggested services added; rates set; services marked Active
- [ ] Client created; quotation created; draft autosaves
- [ ] PDF downloads (check page 1 totals, page 2 terms); Excel opens with formulas
- [ ] Email arrives (PDF + Excel); sending twice sends once
- [ ] Search, filters, sort, CSV export work
- [ ] Forgot-password email arrives; reset link works once
- [ ] Change password; "sign out everywhere"; data export; (test) delete account

## Security
- [ ] Anonymous `GET /api/v1/account/export` → 401; unknown `/api/v1/xyz` → 401
- [ ] CI green (tests, audit, secret scan, bundle check)
- [ ] `npm run audit:prod` shows 0 vulnerabilities
- [ ] Resend domain verified (SPF/DKIM)
- [ ] Turnstile enabled (recommended)
- [ ] 2FA turned on for GitHub, Cloudflare, Neon, Render, Resend accounts

## Operations
- [ ] UptimeRobot (or similar) on `/health/live`
- [ ] `npx wrangler tail` shows no errors during the smoke test
- [ ] A restore from a `pg_dump` has been rehearsed once
- [ ] Rollback commands tested (`wrangler rollback`)
- [ ] LinkedIn link set (`NEXT_PUBLIC_DEVELOPER_LINKEDIN`) and verified

## Documentation
- [ ] Brain reviewed; README accurate; changelog updated
