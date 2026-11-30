# Monitoring

- `GET /health/live` — no database, safe for external uptime monitors (UptimeRobot / Better Stack, free). `GET /health/ready` — runs `SELECT 1`; do not poll it frequently (wakes Neon).
- Logs: `npx wrangler tail` (live) or Cloudflare dashboard → Workers → Logs. Each failure logs `requestId` + exception type only. Every response carries `X-Request-Id`.
- Watch for: "exceeded CPU" (free plan limit), 429 spikes (abuse), `QUOTATION_EMAIL_FAILED` audit events, Resend dashboard bounces.
- Usage: Cloudflare dashboard shows requests/day against the 100,000 limit; Neon console shows compute hours and storage.
