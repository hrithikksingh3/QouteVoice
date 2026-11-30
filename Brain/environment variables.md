# Environment variables

## Worker (`apps/worker`)
Secrets (`npx wrangler secret put NAME`, or `apps/worker/.dev.vars` locally; never commit):

| Name | Purpose |
|---|---|
| `DATABASE_URL` | Neon **pooled** Postgres URL |
| `JWT_KEY` | ≥32 random bytes; signs access tokens and account-recovery links. Rotating it signs everyone out |
| `RESEND_API_KEY`, `RESEND_FROM` | Email provider key and a verified sender, e.g. `QuoteVoice <quotes@your-domain>` |
| `RESEND_REPLY_TO` | optional |

Plain vars (`wrangler.toml [vars]`):

| Name | Default | Purpose |
|---|---|---|
| `ALLOWED_ORIGINS` | – | Comma-separated browser origins allowed to call the API (CORS + CSRF origin check) |
| `WEB_ORIGIN` | – | Frontend origin used in password-reset / verification links |
| `JWT_ISSUER`, `JWT_AUDIENCE` | `QuoteVoice`, `QuoteVoice.Web` | token claims |
| `ACCESS_TOKEN_MINUTES`, `REFRESH_TOKEN_DAYS` | 15, 14 | session lifetimes |
| `AUTH_SECURE_COOKIES` | `true` | set `false` only for http://localhost |
| `AUTH_SAME_SITE` | `Strict` | `Lax` for same-site custom domains, `None` for cross-site |

Binding: `FILES` (Workers KV namespace) for logos.

## Frontend (`apps/web`)
| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | Build-time. Unset = same-origin `/api/v1` (Render rewrite). Local dev: `http://localhost:8787/api/v1` (set by `npm run dev`) |

## Migration script
`DATABASE_URL` (environment or `apps/worker/.dev.vars`).
