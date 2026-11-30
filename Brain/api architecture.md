# API architecture

Base path `/api/v1` (Hono on Cloudflare Workers). JSON in and out; errors use `{ success:false, error:{ code, message }, requestId }` with codes `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `EMAIL_IN_USE`, `RATE_LIMITED`, `TOO_LARGE`, `INTERNAL_ERROR`.

**Auth**: HttpOnly cookies `qv_access` / `qv_refresh` (see [security](security.md)). Writes need `X-QuoteVoice-Request: 1` and an allow-listed `Origin`.
**Validation**: Zod schemas in `src/schemas.ts` on every body; UUID path params checked (malformed → 404); lengths, ranges and counts bounded; bodies ≤ 2 MB, logos ≤ 1 MB.
**Pagination**: `page`, `pageSize` (max 100) on `/clients` and `/quotations`; filters `query`, `status`, `clientId`; sorted by name / newest first.
**Rate limiting**: auth endpoints per IP and per email (Postgres fixed window), account lock after 8 failures, 240 requests/min per signed-in user (in-memory, best effort).
**Versioning**: URL prefix `/api/v1`; breaking changes go to `/api/v2`.

| Area | Routes |
|---|---|
| Auth | `POST /auth/register|login|refresh|logout|forgot-password|reset-password|verify-email|request-verification`, `GET /auth/me` |
| Profile | `GET|PUT /profile`, `POST /profile/logo` |
| Clients | `GET|POST /clients`, `GET|PUT|DELETE /clients/:id`, `POST /clients/:id/logo` |
| Services | `GET|POST /deliverables`, `POST /deliverables/starter`, `PUT|DELETE /deliverables/:id` |
| Packages | `GET|POST /packages`, `GET|PUT|DELETE /packages/:id` |
| Platforms | `GET|POST /social-platforms`, `PUT|DELETE /social-platforms/:id`, `GET|POST /social-profiles`, `PUT|DELETE /social-profiles/:id` |
| Quotations | `GET|POST /quotations`, `POST /quotations/calculate`, `GET|PUT|DELETE /quotations/:id`, `GET /:id/history`, `POST /:id/status|duplicate|send`, `POST /:id/generate/pdf|xlsx` |
| Other | `GET /dashboard`, `GET /files/:id` (public logo), `GET /health/live`, `GET /health/ready` |

The `password` field of `register`, `login` and `reset-password` is the browser-derived 256-bit key (43 base64url chars), not a password.
