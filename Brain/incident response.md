# Incident response — "something bad happened, what now?"

## The 6 steps
1. **Detect** — monitor alert, user report, odd audit events.
2. **Contain** — stop the damage first.
3. **Assess** — what/who/how long.
4. **Fix** — remove the cause.
5. **Recover & communicate** — restore, tell affected users if needed.
6. **Learn** — write down root cause + prevention (add a test).

## Playbooks

### A. A secret leaked (key pasted in chat/git/log)
1. **Rotate immediately:** Neon password, `JWT_KEY`, Resend key, Turnstile secret → `wrangler secret put …`.
2. Rotating `JWT_KEY` signs everyone out (desired).
3. Remove from git history if committed; run `npm run check:secrets`.
4. Review Neon/Resend/Cloudflare access logs.

### B. Suspected account takeover
Sign out everywhere (Settings or `UPDATE "RefreshSessions" SET "RevokedAt"=now() WHERE "UserId"=…`), force a password reset, check `AuditEvents` for logins/exports/deletes, tell the user.

### C. Brute-force / credential-stuffing wave
Watch `LOGIN_FAILED` counts, enable **Turnstile**, add a Cloudflare rate-limit rule, temporarily lower per-IP limits.

### D. Data exposure bug (a user saw another's data)
1. Disable the endpoint (deploy a version returning 503 for it).
2. Find the query missing `"UserId"` filter; fix; add a tenant-isolation test for it.
3. Determine which rows were exposed (audit log, access logs) and notify affected users.

### E. Outage
`/health/live` fails → Cloudflare status/`wrangler rollback`. `/health/ready` fails → Neon status/credentials. Static site down → Render status/rollback.

### F. Bad deploy
`npx wrangler rollback` · Render → Deploys → Rollback. Migrations are additive, so old code still runs.

### G. Email abuse (spam through the app)
Disable the user's sessions, review `EmailDeliveries`, lower limits, enable Turnstile on registration.

## Evidence to keep
Request ids, relevant `AuditEvents` rows, Cloudflare logs, timestamps, what you changed and when.

## After-action template
*What happened · timeline · root cause · impact · what worked · what didn't · prevention (with the test/PR link).*
