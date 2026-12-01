# Environment variables & configuration

**Rule of thumb:** *secrets* are never in git. *Settings* may be.

## Where each kind lives
| Place | For | Committed? |
|---|---|---|
| `apps/worker/.dev.vars` | local API secrets (copy from `.dev.vars.example`) | ❌ git-ignored |
| `wrangler secret put NAME` | production API secrets | ❌ stored in Cloudflare |
| `apps/worker/wrangler.toml` `[vars]` | non-secret API settings | ✅ |
| Render dashboard → Environment | build-time frontend variables | ❌ |

## Worker secrets
| Name | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | ✅ | Neon **pooled** Postgres URL |
| `JWT_KEY` | ✅ | ≥ 32 random bytes; signs access tokens **and** reset/verify links. Rotating it signs everyone out (useful in an emergency). |
| `RESEND_API_KEY`, `RESEND_FROM` | for email | provider key + a verified sender, e.g. `QuoteVoice <quotes@your-domain>` |
| `RESEND_REPLY_TO` | optional | reply-to address |
| `TURNSTILE_SECRET` | optional | turns the bot check **on** server-side |

## Worker settings (`wrangler.toml`)
| Name | Default | Purpose |
|---|---|---|
| `ALLOWED_ORIGINS` | – | comma-separated browser origins allowed (CORS + CSRF) — exact, no trailing slash |
| `WEB_ORIGIN` | – | used to build links in emails |
| `JWT_ISSUER`, `JWT_AUDIENCE` | `QuoteVoice`, `QuoteVoice.Web` | token claims |
| `ACCESS_TOKEN_MINUTES`, `REFRESH_TOKEN_DAYS` | 15, 14 | session lifetimes |
| `AUTH_SECURE_COOKIES` | `true` | `false` only for `http://localhost` |
| `AUTH_SAME_SITE` | `Strict` | `Lax` for same-site custom domains, `None` for cross-site |
| binding `FILES` | – | Workers KV namespace for logos |
| `[triggers] crons` | daily 03:17 UTC | housekeeping |

## Frontend build-time variables (`NEXT_PUBLIC_*` — public by design, baked into JS)
| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | unset = same-origin `/api/v1`. Local dev: `http://localhost:8787/api/v1` |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | optional: shows the Turnstile widget |
| `NEXT_PUBLIC_DEVELOPER_LINKEDIN` | optional: LinkedIn URL for the "Developed by" credit |
> Never put a secret in a `NEXT_PUBLIC_*` variable — everyone can read it in the browser.

## Migration script
`DATABASE_URL` from the environment or `.dev.vars` (only needed for the optional manual runner).

## Things that went wrong (and the rule they taught)
- *Secret saved as an empty string* (interactive prompt on Windows) → **set secrets by piping** and verify with `/health/ready`.
- *Value with `<` `>` in `cmd`* → quote the whole assignment: `set "RESEND_FROM=Name <a@b.c>"`.
- *Old `.env` with real credentials from the previous stack* → delete it and rotate those credentials; the app no longer reads a root `.env`.
