# Troubleshooting

Start with `npx wrangler tail quotevoice-api` (run in `apps/worker`) and reload the failing page. Logs contain request ids and error types only.

| Symptom | Cause / fix |
|---|---|
| Every route returns `INTERNAL_ERROR`, log says `JWT_KEY must be at least 32 bytes` | Secret missing/short. `node -e "process.stdout.write(require('crypto').randomBytes(64).toString('base64url'))" \| npx wrangler secret put JWT_KEY` |
| `/health/ready` 503, log `not a valid URL (connection string: )` | `DATABASE_URL` secret empty. Pipe it instead of pasting: `node -e "process.stdout.write(process.env.DATABASE_URL)" \| npx wrangler secret put DATABASE_URL` |
| Registration fails with a not-null error | Run `npm run db:migrate` (migration 0002) |
| Login works but next request is 401 | Cookie not surviving the Render rewrite: see the fallback in [deploy.md](deploy.md) |
| 403 "could not be verified" | `ALLOWED_ORIGINS` must equal the exact site origin, no trailing slash |
| "exceeded CPU" in the log | Free-plan 10 ms limit: report which route; large PNG/WebP logos are skipped by design |
| Email not arriving | `RESEND_API_KEY` / `RESEND_FROM` empty or sender domain unverified; check the Resend dashboard |
| Logo missing in the PDF | Only JPEG and non-alpha PNG are embedded; re-upload through the app (it converts to JPEG) |
| Windows `cmd`: `The syntax of the command is incorrect` | Quote values containing `< >`: `set "RESEND_FROM=Name <a@b.c>"` |
| Port 8787 already in use after `npm run dev` | Stop the old process (`Get-NetTCPConnection -LocalPort 8787`) |
