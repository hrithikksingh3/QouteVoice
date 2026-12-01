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
