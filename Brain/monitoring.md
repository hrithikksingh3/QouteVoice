# Monitoring & observability

## 1. Health endpoints
| URL | Checks | Use for |
|---|---|---|
| `/health/live` | the Worker is running (no database) | **external uptime monitor** (UptimeRobot, Better Stack — free) |
| `/health/ready` | runs `SELECT 1` (wakes Neon) | manual checks after deploys. **Don't poll it** — it keeps the free DB awake and uses compute hours |
| `/api/v1/health` | same as live, under `/api` | checking the Render rewrite |

## 2. Logs
```powershell
cd apps\worker
npx wrangler tail quotevoice-api --format pretty      # live stream
```
Cloudflare dashboard → Workers → `quotevoice-api` → Logs also works. Every response has `X-Request-Id`; every error body has `requestId`, so a user can quote it.
What a log line contains: request id, exception **type**, and a few of our own safe messages (e.g. `Quotation email failed: Provider rejected the message (422)`). **Never** passwords, tokens, SQL or provider bodies.

## 3. Signals to watch
| Signal | Meaning | Action |
|---|---|---|
| `exceeded CPU` | a request used > 10 ms (free limit) | find the route; large PNG/oversized input? |
| spike of `429` | someone is hammering login | check `AuditEvents` `LOGIN_FAILED`; consider Turnstile |
| `QUOTATION_EMAIL_FAILED` audit events | provider problem | check Resend dashboard, domain verification |
| `Misconfigured: JWT_KEY…` | secret missing | set secret |
| `Readiness check failed. type=NeonDbError` | DB credentials/outage | check `DATABASE_URL`, Neon status |

## 4. Usage dashboards to glance at weekly
Cloudflare: requests/day vs 100,000 · Neon: storage & compute hours · Resend: emails sent/bounced · Render: bandwidth/deploys.

## 5. Useful SQL (run in the Neon console)
```sql
-- failed logins in the last day
SELECT date_trunc('hour',"CreatedAt") h, count(*) FROM "AuditEvents" WHERE "Type"='LOGIN_FAILED' AND "CreatedAt">now()-interval '1 day' GROUP BY 1 ORDER BY 1;
-- recent email failures
SELECT "Recipient","FailureReason","CreatedAt" FROM "EmailDeliveries" WHERE "Status"='failed' ORDER BY "CreatedAt" DESC LIMIT 20;
-- database size
SELECT pg_size_pretty(pg_database_size(current_database()));
```

## 6. Alert ideas (free)
UptimeRobot on `/health/live` (5-min interval) → email/Telegram alert. A weekly calendar reminder to check the four dashboards above.
