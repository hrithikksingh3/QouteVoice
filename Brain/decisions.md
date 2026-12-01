# Decisions — what we chose, what we rejected, and why

Each entry follows **Context → Options → Decision → Consequences**. Interviewers love hearing *trade-offs*; this page is your ammunition.

---

## D1. Cloudflare Worker (TypeScript) instead of ASP.NET Core
- **Context:** the product had to run **free, 24×7**. The first version was ASP.NET Core + EF Core.
- **Options:** (a) keep .NET on a free container host; (b) rewrite the API for Cloudflare Workers; (c) serverless on AWS Lambda/Azure.
- **Decision:** (b).
- **Why:** .NET can't run on Workers; free container hosts **sleep** after idle (cold starts of 30–60 s); Lambda needs a card and more setup. A Worker is always on and has ~0 ms cold start.
- **Consequences:** full rewrite (route-for-route, same JSON shapes); must live within Workers limits (see D4); the old code is archived in `legacy/`.

## D2. Frontend = static export on Render
- **Options:** Next.js server on Render (sleeps on free), Cloudflare Pages, Vercel.
- **Decision:** `next build` with `output: "export"` → Render **Static Site**.
- **Why:** static sites never sleep and are free; the user asked for Render.
- **Consequences:** no server features (route handlers, middleware, image optimisation). The old `/api` proxy route was replaced by a **Render rewrite** to the Worker. Dynamic route `/quotations/[id]` became `/quotations/view?id=`. Security headers come from `render.yaml`.

## D3. Same-origin API through a rewrite (not cross-site cookies)
- **Context:** cookies from `workers.dev` would be *third-party* to `onrender.com` and blocked by Safari/Chrome settings.
- **Decision:** the browser always calls `/api/v1` on the Render origin; Render forwards to the Worker. Cookies stay **first-party** (`SameSite=Strict` works).
- **Fallbacks documented:** custom domain with both apps on the same site, or `SameSite=None` (not recommended).
- **Verified live:** login, reload and logout work through the rewrite.

## D4. The 10 ms CPU budget (the decision that shaped everything)
Cloudflare Workers **free** = ~10 ms CPU/request, 100k requests/day, 3 MB bundle.

| Concern | Rejected | Chosen | Measured |
|---|---|---|---|
| Password hashing | bcrypt/PBKDF2 on the server (100–300 ms) | **browser** does PBKDF2 ×600k; server stores salted SHA-256 of the key | server ≈ 2.5 ms |
| PDF | `pdf-lib` (25–60 ms) | hand-written writer + Helvetica metrics | ≈ 5 ms |
| Excel | ExcelJS (heavy) | hand-built XML + `fflate` store-only zip | ≈ 5 ms |
| Image processing | server-side resize | browser re-encodes to ≤512 px JPEG | 0 on server |
Consequence: some limits (Latin-1 PDFs, password policy enforced in the browser). All documented.

## D5. Keep PostgreSQL on Neon (not D1/SQLite)
- **Why:** the schema and existing data stay valid; real `numeric`, transactions, `jsonb`; Neon's HTTP driver works inside Workers.
- **Trade-off:** Neon free compute **sleeps after ~5 min** and wakes in ≈1 s (still "always available"). We therefore **do not** ping it on a timer (that would burn the 100 free compute-hours in ~2 weeks). The daily cron is the only scheduled DB touch.

## D6. No ORM — raw parameterised SQL
- **Options:** Prisma/Drizzle/Kysely vs plain SQL.
- **Decision:** plain SQL through a tiny `Db` interface.
- **Why:** bundle size and CPU matter; exact control; SQL is easy to review; avoids ORM cold-start cost.
- **Cost:** manual mapping (`camelDeep`), more typing. Mitigated by `to_jsonb()` row serialisation and tests.

## D7. Hono + Zod
- **Hono:** tiny, built for Workers, Express-like. **Zod:** schema validation with TypeScript inference; also what the original prompt asked for.

## D8. Database-backed rate limiting
- **Problem:** Worker instances share no memory, so an in-memory counter can be bypassed by hitting different instances.
- **Decision:** auth limits live in Postgres (`RateLimits`, upsert-increment in one statement). Per-user general limiter is in-memory (best effort) because a DB write per request would double DB load.
- **Alternative later:** Cloudflare Durable Objects / the Rate Limiting binding.

## D9. Deny-by-default authentication
- **Old way:** a list of *protected* prefixes (forget one → exposed).
- **New way:** one middleware protects `/api/v1/*` and a short **public allow-list** is the exception. A test enumerates every registered route.
- **Lesson from research:** AI-generated apps most often fail by forgetting an endpoint.

## D10. Automatic migrations (`ensureSchema`)
- **Problem:** manual `npm run db:migrate` repeatedly failed for the owner (shell quoting, wrong variable) and a missed migration broke registration.
- **Decision:** bundle SQL into the Worker and apply pending migrations on first use per instance (idempotent SQL, recorded in `_worker_migrations`).
- **Risk accepted:** DDL from the app role; mitigated by additive-only, idempotent migrations and tests that build the DB through the same path.

## D11. Snapshots in quotations
Lines copy name/rate/description so history never changes when the catalog does.

## D12. Money as BigInt cents
See [quotation engine](quotation%20engine.md).

## D13. Last-write-wins for drafts
Drafts autosave full snapshots; optimistic concurrency (version columns) would turn harmless delayed autosaves into user-visible conflicts. Trade-off documented in the compliance audit.

## D14. Specific error for "email already registered"
Originally a generic message hid a real database error. Now 409 `EMAIL_IN_USE` is explicit (better UX); enumeration is mitigated by rate limits. Other failures are *never* disguised as this.

## D15. Optional Turnstile
Off by default so the app works with zero setup; one secret + one site key turn it on. Verification **fails closed**.

## D16. Hand-rolled UI instead of Tailwind/shadcn
Smaller CSS, no build plugin, fine for ~15 screens. Trade-off: less consistent design-system tooling (called out in the compliance audit).
