# Admin guide — operating QuoteVoice

QuoteVoice has **no admin panel and no admin role** by design (fewer ways to be attacked). "Admin" means *the person who owns the Cloudflare, Neon, Render and Resend accounts*.

## Routine
| Frequency | Task |
|---|---|
| Daily (automatic) | cron cleans expired sessions/rate-limit rows |
| Weekly | glance at Cloudflare (requests vs 100k), Neon (storage/compute), Resend (sent/bounced), Render (builds); merge Dependabot PRs after CI passes |
| Monthly | `npm run audit:prod`, review `LOGIN_FAILED` trends, test a restore from your own `pg_dump` |
| Quarterly | rotate `JWT_KEY` (signs users out — announce it), review third-party accounts' 2FA |

## Common tasks
| Task | How |
|---|---|
| Deploy backend | `npm run deploy:worker` |
| Deploy frontend | `git push` |
| Roll back | `npx wrangler rollback` / Render → Rollback |
| Rotate a secret | `… \| npx wrangler secret put NAME` (see [deploy](deploy.md)) |
| Read live logs | `npx wrangler tail quotevoice-api --format pretty` |
| Look up a user | Neon SQL: `SELECT "Id","Email","CreatedAt" FROM "Users" WHERE "Email"=lower('x@y.z');` |
| Force-logout a user | `UPDATE "RefreshSessions" SET "RevokedAt"=now() WHERE "UserId"='…';` |
| Unlock a locked account | `UPDATE "Users" SET "FailedLoginCount"=0,"LockedUntil"=NULL WHERE "Email"='…';` |
| Mark email verified | `UPDATE "Users" SET "EmailVerified"=true WHERE "Email"='…';` |
| Delete a user (legal request) | ask them to use *Delete account*; or run the same deletes as `routes/account.ts` in order |

## Rules for handling user data
Do not browse user data without a support or legal reason. Never paste real user data into chats/tickets. Prefer the user's own *Download my data* when they ask for a copy.

## Capacity watch
See [scaling and capacity](scaling%20and%20capacity.md) — the first limits you will hit are Resend (100/day) and Workers (100k requests/day).

## Admin console (`/admin`) — added 2026-12-01
The text above says "no admin panel". That changed: there is now a small **owner-only** console.

**How to switch it on**
1. `echo you@example.com | npx wrangler secret put ADMIN_EMAILS` (comma-separate several). It is a *secret*, so your address is not in git.
2. Sign in with that address and **verify the email** (an unverified address is never admin, so nobody can register your address first and become admin).
3. An **Admin** link appears in the sidebar. Everyone else gets a plain `404` from `/api/v1/admin/*` (the routes are not discoverable).

**What it does:** overview numbers (users, 24 h/7 d sign-ups, active users, failed logins, emails, database size vs 512 MB), sign-up settings, invitation codes, user list (search, filter unverified/disabled), disable / enable / delete a user, "Run clean-up now". Admin accounts themselves cannot be disabled or deleted from the console.

## How do I stop too many people or bots signing up? (user management)
Use these, strongest first:
| Control | Where | Effect |
|---|---|---|
| **Closed** mode | Admin → Sign-up control | nobody new can register |
| **Invite only** | same | registration needs a code `QV-XXXX-XXXX-XXXX` you create (one-use or multi-use, optional expiry). Codes are shown once; only a hash is stored |
| **Maximum users** | same (0 = unlimited) | once reached, status becomes *full* and sign-ups stop |
| Env defaults | `SIGNUP_MODE`, `MAX_USERS` in `wrangler.toml` | used until you change the setting in the console (the database value then wins) |
| Disposable email block | automatic | throw-away domains are refused |
| Turnstile | optional | bot check on register/login ([security](security.md)) |
| Verified email to *send* | automatic | unverified accounts can build quotations but cannot email them, so a bot cannot use you as a spam relay |
| Per-account **quotas** | automatic | clients 500, services 300, packages 100, quotations 3000, platforms 50, profiles 30 (override with `QUOTA_CLIENTS` etc.) |
| Rate limits | automatic | Postgres counters per IP/email plus a per-user limit |
| Disable / delete | Admin → Users | removes an abusive account and all its data (logos too) |
Typical free-tier setup: **invite only** + **max users 25**, hand out codes to people you know.

## Daily clean-up (cron 03:17 UTC)
Besides expired sessions and rate-limit rows it marks old open quotations *Expired*, deletes unverified accounts that never confirmed, and removes expired invites. "Run clean-up now" runs the same job.
