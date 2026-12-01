# API architecture & reference

Base URL (production): `https://quotevoice.onrender.com/api/v1/…` (Render rewrites to the Worker). JSON in, JSON out.

## 1. Conventions
| Topic | Rule |
|---|---|
| **Style** | REST: nouns in URLs, verbs in HTTP methods. `GET` read, `POST` create/action, `PUT` replace, `DELETE` remove. |
| **Auth** | HttpOnly cookies set by login. **Everything requires a session** except the public list below. |
| **Writes** | Must send header `X-QuoteVoice-Request: 1` and an allow-listed `Origin` (CSRF defence). |
| **Validation** | Zod schema per body (`src/schemas.ts`); unknown fields ignored; lengths/ranges bounded. |
| **IDs** | UUIDs. A malformed id → `404` (never `500`). |
| **Pagination** | `?page=1&pageSize=20` (max 100) → `{ items, total, page, pageSize }`. |
| **Search / sort / filter** | `query`, `sort`, `status`, `clientId` (see each endpoint). |
| **Errors** | `{ "success": false, "error": { "code": "…", "message": "…" }, "requestId": "…" }` |
| **Limits** | body ≤ 2 MB, logo ≤ 1 MB, ≤ 200 lines per quotation, ≤ 240 requests/min per user. |
| **Versioning** | URL prefix `/api/v1`. A breaking change would be `/api/v2`. |
| **Trailing slash** | tolerated (`/clients/` = `/clients`). |

### Error codes
`VALIDATION_ERROR 400` · `CAPTCHA_REQUIRED/FAILED 400` · `UNAUTHORIZED 401` · `FORBIDDEN 403` (CSRF) · `WRONG_PASSWORD 403` · `NOT_FOUND 404` · `CONFLICT 409` · `EMAIL_IN_USE 409` · `TOO_LARGE 413` · `RATE_LIMITED 429` · `LOGO_STORAGE_UNAVAILABLE 503` · `INTERNAL_ERROR 500`.

### Public routes (no login) — the complete list
`POST /auth/register|login|refresh|logout|forgot-password|reset-password|verify-email` · `GET /files/:id` (logo image, unguessable id) · `GET /health` — plus `GET /health/live`, `/health/ready` outside `/api`.

## 2. Endpoint reference

### Auth
| Method & path | Body → Result |
|---|---|
| `POST /auth/register` | `{email, password(derived key), displayName, turnstileToken?}` → `201 {success}` + cookies |
| `POST /auth/login` | `{email, password(derived key), turnstileToken?}` → `200` + cookies · `401` wrong · `429` throttled |
| `POST /auth/refresh` | (cookie) → new cookies; refresh token is single-use |
| `POST /auth/logout` | revokes this session, clears cookies → `204` |
| `GET /auth/me` | → `{id, displayName, email, emailVerified}` |
| `POST /auth/forgot-password` | `{email}` → always `{success:true}` |
| `POST /auth/reset-password` | `{token, email?, password(key)}` → revokes all sessions |
| `POST /auth/request-verification`, `POST /auth/verify-email` | e-mail verification |

### Account (self-service)
| | |
|---|---|
| `POST /account/change-password` | `{currentPassword, newPassword}` (both derived keys) → signs out other devices |
| `POST /account/logout-all` | revoke every session |
| `GET /account/activity` | `{activeSessions, events[40]}` |
| `GET /account/export` | downloads all your data as JSON |
| `POST /account/delete` | `{password, confirm:"DELETE"}` → permanent |

### Business profile
`GET /profile` · `PUT /profile` (identity + defaults + document options + templates; **omitted optional fields are kept**) · `POST /profile/logo` (multipart `file`).

### Clients
`GET /clients?page&pageSize&query&sort=name|company|newest|oldest` (items include `quotationCount`) · `POST /clients` · `GET|PUT|DELETE /clients/:id` (delete = archive) · `POST /clients/:id/logo`.

### Services (deliverables)
`GET /deliverables?platform=` · `POST /deliverables` · `POST /deliverables/starter` (adds missing suggested services, inactive @ 0) · `PUT|DELETE /deliverables/:id`.

### Packages
`GET /packages` · `POST /packages` · `GET|PUT|DELETE /packages/:id`. Response includes computed `individualValue` and `finalPrice`.

### Platforms & social profiles
`GET|POST /social-platforms` · `PUT|DELETE /social-platforms/:id` (renaming cascades to services/profiles) · `GET|POST /social-profiles` · `PUT|DELETE /social-profiles/:id`.

### Quotations
| | |
|---|---|
| `GET /quotations?page&pageSize&query&status&clientId&sort=newest|oldest|expiry|client|number` | list rows incl. **`total`** and client/company; `query` searches number, campaign, client name and company |
| `POST /quotations/calculate` | `{items[{quantity,unitRate}], packages[{finalPrice}], discountAmount, taxRate, adjustmentAmount}` → totals (the live preview) |
| `POST /quotations` | full quotation body → `201 {id, number, totals}` |
| `GET /quotations/:id` | `{quotation, totals}` |
| `PUT /quotations/:id` | replace a **draft** (409 if not a draft) |
| `POST /quotations/:id/status` | `{status}` — only valid transitions |
| `DELETE /quotations/:id` | soft delete; only Draft/Cancelled |
| `POST /quotations/:id/generate/pdf|xlsx` | file download; first download turns Draft → Generated |
| `POST /quotations/:id/send` | `{recipient, subject, message, includeExcel, idempotencyKey}` → `{deliveryId, status}`; replays return `replayed:true` |
| `POST /quotations/:id/duplicate` | new draft copy |
| `GET /quotations/:id/history` | audit events for this quotation |

### Dashboard
`GET /dashboard` → `{metrics{totalQuotations, drafts, sent, accepted, quotedValue, acceptedValue, pipelineValue, winRate, expiringSoon}, trend[6 months], recentQuotations, recentClients, packages}`.

## 3. A complete example
```http
POST /api/v1/quotations
Content-Type: application/json
X-QuoteVoice-Request: 1

{ "clientId": "…uuid…", "campaignName": "Summer Launch",
  "issueDate": "2026-06-01", "expiryDate": "2026-07-01", "currency": "INR",
  "discountAmount": 5000, "taxRate": 18, "adjustmentAmount": 0,
  "items": [ {"platform":"Instagram","name":"Reel","quantity":2,"unitRate":15000},
             {"platform":"Instagram","name":"Story","quantity":3,"unitRate":4000},
             {"platform":"YouTube","name":"Short","quantity":1,"unitRate":8000} ],
  "packages": [] }

→ 201 { "id": "…", "number": "QV-Q-2026-0001",
        "totals": { "subtotal": 50000, "discount": 5000, "tax": 8100, "total": 53100 } }
```
Note: the client never sends totals; any `total` field is ignored.

## 4. The status machine
```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Generated: download PDF/Excel
  Draft --> Sent: email
  Generated --> Sent: email
  Sent --> Accepted
  Sent --> Rejected
  Draft --> Cancelled
  Generated --> Cancelled
  Generated --> Expired: after expiry date
  Sent --> Expired: after expiry date
  Sent --> Cancelled
```
Only drafts can be edited. Downloading never changes a Sent/Accepted quotation back.

## 5. Idempotency for email (important concept)
`/send` takes an `idempotencyKey` (a UUID the browser makes per attempt). The server hashes `userId:quotationId:key`, **inserts that key into a unique column first**, and only then calls the provider. Retrying the same key returns the stored result instead of sending twice. A *new* attempt uses a new key.

## 6. Rate limiting summary
| What | Limit | Where counted |
|---|---|---|
| login/register/forgot/reset per **IP** | 100/min | Postgres `RateLimits` |
| login/register per **email** | 10/min (forgot: 5/min) | Postgres |
| failed logins per account | 8 → locked 15 min | `Users` row |
| change-password / delete-account | 5/min · 3/min | Postgres |
| any signed-in request per user | 240/min | memory (best effort per instance) |

## Added 2026-12-01
| Route | Notes |
|---|---|
| `DELETE /clients/:id[?cascade=1]` | 409 `CLIENT_HAS_QUOTATIONS {quotations}` without cascade |
| `DELETE /deliverables/:id[?force=1]` | 409 `SERVICE_IN_USE {packages}` without force |
| `DELETE /packages/:id`, `/social-platforms/:id`, `/social-profiles/:id` | permanent |
| `DELETE /quotations/:id`, `POST /quotations/bulk-delete` (up to 100 ids) | permanent, with email history |
| `POST /quotations/preview/pdf` | sample PDF with optional unsaved design overrides |
| `GET /account/storage`, `POST /account/purge-archived` | counts / remove legacy archived rows |
| `GET /auth/signup-config` (public) | `{mode: open, invite, closed or full}` |
| `/admin/overview`, `/admin/users`, `/admin/users/:id/disable` and `/enable`, `DELETE /admin/users/:id`, `/admin/settings`, `/admin/invites`, `/admin/cleanup` | owner only; non-admin gets 404 |

New error codes: `QUOTA_EXCEEDED` (403, `details {limit, resource}`), `EMAIL_NOT_VERIFIED`, `SIGNUPS_CLOSED`, `SIGNUPS_FULL`, `INVITE_INVALID`, `DISPOSABLE_EMAIL`. Error bodies may carry `details`.
