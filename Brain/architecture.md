# Architecture

```mermaid
flowchart LR
  B[Browser] -->|static files| R[Render Static Site]
  B -->|/api/v1 via rewrite| W[Cloudflare Worker - Hono]
  W --> N[(Neon Postgres)]
  W --> K[(Workers KV: logos)]
  W --> E[Resend]
```

- **Frontend** (`apps/web`): Next.js static export, client-side rendering, calls `/api/v1`.
- **API** (`apps/worker/src`): `app.ts` (middleware: config check, security headers, body limit, CORS, CSRF, auth), `routes/` (auth, catalog, quotations, dashboard), `money.ts` (single pricing engine, BigInt minor units), `documents/` (PDF + XLSX writers), `storage.ts` / `email.ts` (ports with KV / Resend adapters), `db.ts` (Neon driver, transactional batch).
- **Auth**: HttpOnly `qv_access` (15 min JWT) + `qv_refresh` (14 d, opaque, hash stored, single-use rotation); sessions are revocable (every request checks `RefreshSessions`).
- **Tenancy**: every query is scoped by `UserId` from the verified token; foreign IDs return 404.
- **Quotation flow**: UI posts line items → server recomputes totals (client totals are never read) → rows replaced in one transaction → documents rendered from the stored rows + the same pricing engine.
- **Email**: renders PDF (+XLSX) → claims a unique idempotency key row → calls Resend with the same key → records result. Retries replay the stored outcome.
- **Errors**: `{ success:false, error:{code,message}, requestId }`; internals are never returned.
