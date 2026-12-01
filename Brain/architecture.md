# Architecture — how the pieces fit together

## 1. In plain English

Think of a restaurant:

| Restaurant | QuoteVoice |
|---|---|
| Customer | the user's **browser** |
| Menu + dining room | the **frontend** (static pages on Render) |
| Waiter | the **API** (Cloudflare Worker) — takes orders, checks you're allowed, brings food |
| Pantry / ledger | **PostgreSQL** database (Neon) |
| Coat-check for small items | **KV** (logo images) |
| Courier | **Resend** (emails) |
| Door bouncer | **security checks** (login, rate limits, optional Turnstile) |

The customer never walks into the pantry; the waiter does. In the same way, the browser **never talks to the database** — only to the API, which enforces every rule.

## 2. Components and responsibilities

```mermaid
flowchart TB
  subgraph Browser
    UI["React pages<br/>(apps/web/app)"]
    LIB["lib/api.ts · lib/kdf.ts<br/>lib/breach.ts · lib/template.ts"]
  end
  subgraph Render["Render Static Site"]
    FILES["HTML / JS / CSS files"]
    RW["rewrite /api/* → Worker<br/>+ security headers (CSP, HSTS…)"]
  end
  subgraph Worker["Cloudflare Worker (apps/worker/src)"]
    MW["app.ts — middleware chain"]
    R["routes/ auth · account · catalog · quotations · dashboard"]
    CORE["money.ts · schemas.ts · security.ts · http.ts"]
    DOCS["documents/ pdf.ts · pdfwriter.ts · xlsx.ts"]
    PORTS["db.ts · storage.ts · email.ts · schema.ts"]
  end
  UI --> LIB --> RW --> MW --> R --> CORE
  R --> DOCS
  R --> PORTS
  FILES -.served to.-> UI
  PORTS --> NEON[("Neon Postgres")]
  PORTS --> KV[("Workers KV")]
  PORTS --> RESEND["Resend API"]
```

| Layer | Responsibility | Never does |
|---|---|---|
| **Pages/components** (`apps/web`) | show data, collect input, call the API | calculate money, decide permissions |
| **`lib/api.ts`** | one place that calls the API, refreshes sessions, turns errors into friendly messages | show raw server errors |
| **Middleware** (`app.ts`) | config check, security headers, size limit, CORS, CSRF, **auth for everything not public** | business logic |
| **Routes** | validate input (Zod), run SQL, build the JSON reply | trust the client's totals or user id |
| **`money.ts`** | the *only* pricing implementation | I/O |
| **Ports** (`db`, `storage`, `email`) | the only code that touches Neon / KV / Resend | business rules |

"Ports" are small interfaces (`Db`, `FileStorage`, `EmailService`). Tests plug in fakes; production plugs in Neon/KV/Resend. This is the *ports-and-adapters* (hexagonal) idea without ceremony.

## 3. A request's journey: "I click *Download PDF*"

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as Render (rewrite)
  participant W as Worker
  participant D as Neon DB
  B->>R: POST /api/v1/quotations/{id}/generate/pdf (cookie qv_access)
  R->>W: same request, forwarded
  W->>W: 1. config check, security headers, body-size limit
  W->>W: 2. CORS + CSRF (custom header + allowed Origin)
  W->>W: 3. ensureSchema (once per instance)
  W->>D: 4. is this session still valid? (RefreshSessions)
  W->>W: 5. per-user rate limit (240/min)
  W->>D: 6. load quotation + client + items + packages WHERE UserId = me
  W->>D: 7. load my profile (brand colour, payment details…)
  W->>W: 8. money.ts recomputes totals (BigInt cents)
  W->>W: 9. pdf.ts lays out pages → pdfwriter.ts writes PDF bytes (~5 ms)
  W->>D: 10. status Draft→Generated + audit event (one transaction)
  W-->>B: 200 application/pdf (attachment)
```
Every step is a real file — see [backend code tour](backend%20code%20tour.md).

## 4. Authentication at a glance
Register/login → the browser derives a key from the password → the Worker stores/compares a hash → issues two **HttpOnly cookies** (`qv_access` 15 min, `qv_refresh` 14 days). Details and diagrams: [authentication](authentication.md).

## 5. Data flow principles
1. **Server is the source of truth** for prices, ownership, status rules.
2. **Snapshot, don't reference:** a quotation copies each item's name/rate, so editing your catalog later can't change history.
3. **Scoped everywhere:** every SQL query includes `"UserId" = <token's user>`.
4. **Atomic writes:** multi-step changes use one database transaction (`db.batch`).
5. **Fail safe:** errors return a generic body + request id; details go to logs only.

## 6. Error handling model
- Known problems throw `HttpError(status, code, message)` → JSON `{ success:false, error:{code,message}, requestId }`.
- Anything unexpected → `500 INTERNAL_ERROR` (generic). The log records the **type**, never the message (messages can contain secrets).
- The frontend maps `code` → friendly text (`lib/errors.ts`); it never prints server text verbatim.

## 7. Deployment architecture
```mermaid
flowchart LR
  G[GitHub repo] -->|push| RB["Render build:<br/>npm ci && npm run build:web"]
  RB --> SITE["Static site (CDN)"]
  Dev["wrangler deploy<br/>(from your PC)"] --> WK["Cloudflare Worker"]
  WK -->|auto-applies pending migrations| DB[("Neon")]
```
- Frontend deploys itself on every `git push`.
- Backend deploys with `npm run deploy:worker` (or Cloudflare's GitHub integration).
- Database changes ship *inside* the Worker (`ensureSchema`) — no manual step.

## 8. Why not the "normal" stack?
The original project used ASP.NET Core + EF Core. .NET cannot run on Cloudflare Workers and every free always-on container host sleeps, so the API was re-written in TypeScript. See [decisions](decisions.md) D1–D6.
