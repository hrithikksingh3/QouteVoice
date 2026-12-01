# Interview preparation — QuoteVoice

How to use this page: **read the pitch aloud 3 times**, then cover the answers and quiz yourself. Answers are written to be *spoken* (short first sentence, details after). If you don't know something, say *"I'd verify that, but my understanding is…"* — honesty beats bluffing.

---

## 0. The pitches

### 30 seconds
"QuoteVoice is a SaaS for creators and freelancers to build professional quotations: they save their services and clients, build a quote with server-calculated pricing, download a branded PDF or Excel, and email it to the client. It's a TypeScript API on Cloudflare Workers with PostgreSQL, a static Next.js frontend, and it runs entirely on free tiers, always on."

### 2 minutes
"I built it end to end. The frontend is Next.js exported as static files, hosted on Render, so it never sleeps. The API is a Cloudflare Worker using Hono and Zod, talking to Neon Postgres with parameterised SQL. The interesting constraint was Cloudflare's free-tier **10 ms CPU limit per request**. That led to three design decisions: password key-stretching runs in the **browser** (the server only stores a hash of the derived key), the **PDF generator is hand-written** (5 ms instead of 60 ms with a library), and the Excel file is built directly as XML. Security is layered: deny-by-default routes, tenant scoping in every query, HttpOnly cookies with refresh-token rotation, CSRF checks, rate limiting, and a CI secret scanner. I verified it with 92 automated tests, including a test that enumerates every route to prove it requires authentication, and I tested the real UI in a browser."

### 5-minute walk-through order
1. Problem & users → 2. Architecture diagram → 3. A request journey (Download PDF) → 4. Money correctness → 5. Auth design (and why) → 6. The 10 ms constraint → 7. Testing → 8. Bugs I hit & fixed → 9. Limits & next steps.

---

## 1. Project & product
**Q: What problem does it solve?** Freelancers make quotes in Word/Excel: inconsistent, error-prone, no tracking. QuoteVoice standardises pricing, branding, delivery and status tracking.

**Q: Who are the users, what are the main features?** Creators/agencies. Services catalogue, clients, packages, quotation builder with autosave, PDF/Excel, email, status workflow, dashboard, settings (defaults, templates, numbering), account controls.

**Q: What was your role?** Full-stack ownership: requirements, architecture, database, API, frontend, security, tests, deployment, documentation.

**Q: Biggest challenge?** Running a real SaaS on free tiers with a 10 ms CPU limit; and keeping money, security and documents correct under that constraint.

---

## 2. Architecture & system design
**Q: Draw the architecture.** Browser → Render static site → (rewrite `/api`) → Cloudflare Worker → Neon Postgres / KV / Resend. (Draw [this diagram](architecture.md).)

**Q: Why this stack?** Free, always-on, minimal ops. Static CDN frontend + stateless edge API scale horizontally for free; Postgres gives transactions and exact decimals.

**Q: Why not a monolith on a VPS / container host?** Free container hosts sleep (cold starts), a VPS costs money and needs patching. A Worker has no cold start and no servers to manage.

**Q: What does "stateless" mean here and why does it matter?** The Worker keeps nothing between requests that matters; sessions are DB rows. So any instance can serve any request — scaling is "run more instances".

**Q: Why a rewrite proxy instead of calling the Worker directly from the browser?** Cookies. `workers.dev` and `onrender.com` are different sites; browsers block third-party cookies. The rewrite makes the API appear on the same origin so `SameSite=Strict` HttpOnly cookies work. (Fallback: same-site custom domain.)

**Q: Explain "ports and adapters" in your code.** `Db`, `FileStorage`, `EmailService` are interfaces. Production plugs in Neon/KV/Resend; tests plug in PGlite and fakes. Business code never imports a provider.

**Q: How would you scale it 100×?** See [scaling](scaling%20and%20capacity.md): Workers Paid, Neon paid + read replica, queue for email, R2 for files, KV cache for the dashboard, WAF/Turnstile.

**Q: What are the bottlenecks, in order?** Email cap (100/day) → 100k requests/day → Neon compute/wake time → storage.

**Q: What happens if Neon goes down?** Static pages still load; API data calls fail with generic errors; `/health/live` stays green, `/health/ready` is 503. Recovery: Neon status/credentials; no data loss (managed Postgres + PITR).

**Q: Single points of failure?** Neon primary (single region) and the owner's account access. Mitigation: backups and 2FA on all vendor accounts.

**Q: CAP / consistency?** Postgres is strongly consistent. KV is eventually consistent but only stores immutable logos.

---

## 3. Frontend
**Q: Why Next.js if it's a static export?** File routing, TypeScript, bundling, great DX. We disabled server features.

**Q: How do you manage state?** Local `useState/useEffect` per page; the server is the source of truth. I avoided Redux/React-Query because pages are independent and small. Trade-off: no shared cache, so some data is re-fetched. Next step: TanStack Query.

**Q: Why not Tailwind/shadcn?** Smaller CSS, no build plugin, fast. Trade-off: less design-system tooling (acknowledged gap).

**Q: How does the API client work?** One `api()` function adds credentials and the CSRF header, refreshes the session once on 401 (shared promise so parallel calls don't stampede), and maps errors to friendly messages.

**Q: How does live search work?** Debounced 400 ms; the Search button/Enter applies immediately; results ignore stale responses (`current` flag) to avoid out-of-order updates.

**Q: How do you handle loading/empty/error states?** Skeletons, empty-state cards with next actions, error banners with retry, toasts for actions.

**Q: Accessibility?** Labels, `role="search"`, `aria-pressed`, `aria-live` strength meter, focus rings, native `<dialog>`, reduced-motion.

**Q: How do you prevent XSS on the frontend?** React escapes by default, no `dangerouslySetInnerHTML`, CSP, JSON-only API.

**Q: Why is the quotation page `/quotations/view?id=…`?** Static export can't pre-render unknown ids; query string solves it.

**Q: A bug you hit here?** I changed links to add trailing slashes and my search-and-replace also changed *API* paths; lists showed errors. Fix: Worker tolerates trailing slashes; plus two guard tests (links must target existing pages; API paths never end with `/`).

---

## 4. Backend & API
**Q: Walk me through the middleware order.** config check → deps + auto-migration → security headers → body-size limit → CORS → CSRF → **deny-by-default auth** → routes → error handler.

**Q: Why Hono? Why Zod?** Hono is tiny and made for Workers; Zod gives runtime validation with inferred types.

**Q: How do you validate input?** Zod per route; bounded lengths; unknown fields stripped (prevents mass assignment); UUID path params validated (bad id → 404).

**Q: REST conventions you followed?** Nouns, HTTP verbs, status codes, pagination envelope, consistent error shape with `requestId`.

**Q: How do you do pagination and search safely?** `LIMIT/OFFSET` with max 100, total via a second query in the same batch; `ILIKE` with escaped wildcards; sort chosen from a **whitelist** (never interpolating user input into `ORDER BY`).

**Q: Idempotency?** Email send: unique key claimed before the external call; retries return the stored result. Migrations: `IF NOT EXISTS`.

**Q: How do you handle errors?** Throw `HttpError`; global handler returns a stable JSON shape; unexpected errors are generic; logs hold only the error *type*.

**Q: What is `db.batch` and why?** One transaction + one HTTP round trip with the Neon driver; used for multi-statement writes (e.g. save draft = update + delete lines + insert lines + audit).

**Q: N+1 queries?** Avoided: a single SQL with `jsonb_agg` subselects builds a quotation with client/items/packages; lists compute totals via sub-sums.

**Q: How do you version the API?** `/api/v1`; additive changes only; new major → `/v2`.

**Q: Why no ORM?** Bundle/CPU budget, control, readability. Cost: manual mapping.

**Q: How did you keep the old frontend working after the rewrite?** Kept URLs and JSON shapes identical (camelCase, status names as strings, same error codes) so the UI barely changed.

---

## 5. Database
**Q: Explain your schema.** Users → one Profile, many Clients/Services/Packages/Quotations; Quotations → items/packages (snapshots); plus sessions, audit, email deliveries, rate limits. (See [ER diagram](database%20architecture.md).)

**Q: Why UUID primary keys?** Non-guessable (helps against enumeration), generated client-side so I can build multi-statement batches without round trips.

**Q: Why `numeric(18,2)` not float?** Exact decimals. Floats can't represent 0.1.

**Q: What indexes did you add and why?** `(UserId, Name)` clients, `(UserId, Status, CreatedAt)` and `(UserId, ExpiryDate)` quotations for list/filter, unique `(UserId, Number)`, unique email/token-hash/idempotency key, FK indexes.

**Q: What is a transaction? Where do you use one?** All-or-nothing group of statements. Registration (user+profile+audit+session), saving a draft, deleting an account.

**Q: Soft delete vs hard delete?** Business records are soft-deleted (`DeletedAt`) so history survives; account deletion is hard (privacy).

**Q: Why snapshot quotation lines?** Changing a service's rate must not alter past quotations.

**Q: How do migrations work?** Plain SQL, idempotent, additive; bundled into the Worker which applies pending ones on first use and records them; also a CLI runner.

**Q: A migration bug you hit?** The database had been created by the old .NET migrations which left NOT NULL columns without defaults; my `CREATE TABLE IF NOT EXISTS` skipped them and registration failed. I added migration `0002` with defaults and a test that **rebuilds a default-less database** to reproduce the failure.

**Q: How do you prevent one user reading another's data?** Every query filters by `UserId` from the verified token; foreign ids return 404; a test runs 16 operations as another user.

**Q: Would you use Row-Level Security?** It's a good defence-in-depth next step (policy on `UserId` via `set_config`). I didn't because the HTTP driver issues separate statements; batches would be needed.

**Q: SQL injection?** Parameterised queries; `ORDER BY` whitelisted; LIKE wildcards escaped; tested with hostile input.

---

## 6. Authentication & security  *(expect lots of questions here)*
**Q: Walk me through login.** Browser derives a key with PBKDF2 (600k rounds, salt from email) → sends only the key → Worker rate-limits, checks lock, compares hash in constant time → issues an HttpOnly access cookie (JWT, 15 min) and a refresh cookie (random, 14 days, hash stored).

**Q: Why derive the key in the browser?** Free Workers have ~10 ms CPU; a strong server hash takes 100–300 ms. The browser has CPU to spare. A DB leak still costs an attacker 600k PBKDF2 rounds *per guess*.

**Q: Isn't the derived key just "the password" now (pass-the-hash)?** Yes, it's the credential — but it's 256-bit high-entropy and only valid for *this app*; stored form is a salted SHA-256 of it. The attacker can't reverse it to the human password to attack other sites, and guessing the password still needs the full KDF.

**Q: Downsides of this design?** Server can't enforce a password policy; clients must implement the KDF (direct API users); legacy bcrypt accounts must reset. I documented these.

**Q: JWT vs sessions?** I use both: a short-lived JWT for speed, plus a server-side session row checked on every request, so revocation is immediate.

**Q: What is refresh-token rotation?** Each refresh token works once: an atomic `UPDATE … WHERE RevokedAt IS NULL RETURNING` claims it. A stolen, already-used token is useless.

**Q: Cookie flags and why?** HttpOnly (JS can't read → XSS can't steal), Secure (HTTPS only), SameSite=Strict (not sent cross-site → CSRF), Path=/api (scope).

**Q: How do you stop CSRF?** SameSite=Strict + required custom header + Origin allow-list + CORS allow-list.

**Q: How do you stop brute force?** Per-IP and per-email limits in Postgres, account lock after 8 failures, equal-work for unknown users, optional Turnstile, uniform error messages.

**Q: Password reset security?** Signed 30-min token in the URL fragment (not logged), bound to the current password hash (single-use), same response whether the email exists, revokes all sessions.

**Q: How do you stop IDOR?** Scope every query by user; return 404 not 403 for others' ids; tests.

**Q: What is deny-by-default and how did you prove it?** Everything under `/api/v1` requires a session unless on a 9-pattern allow-list. A test enumerates `app.routes` and asserts anonymous calls to every non-public route return 401.

**Q: How do you protect file uploads?** Type allow-list, magic-byte check, 1 MB cap, random names, SVG rejected, `nosniff` + sandbox CSP, browser re-encodes.

**Q: Secrets handling?** Cloudflare secrets/`.dev.vars` (git-ignored); CI secret scanner; history scanned; frontend only has public keys.

**Q: What does your CSP do and what is its weakness?** Restricts scripts/frames/connections to our origin (+ Turnstile). Weakness: `'unsafe-inline'` scripts because the static export needs inline bootstrap code; mitigated by React escaping and no HTML injection points.

**Q: What would you add next for security?** TOTP 2FA, RLS, nonce-based CSP, WAF rules, audit-log alerts.

**Q: OWASP Top 10 mapping?** A01 Broken Access Control → tenant scoping + deny-by-default; A02 Crypto failures → KDF, HTTPS, hashing; A03 Injection → parameterised SQL, Zod; A04 Insecure design → threat model; A05 Misconfig → headers, CORS allow-list, generic errors; A06 Vulnerable components → audit + Dependabot; A07 Auth failures → lockout, rotation; A08 Integrity → CI, signed tokens; A09 Logging → audit log, safe logs; A10 SSRF → no user-directed fetches.

---

## 7. Money, PDF, Excel, email
**Q: Why compute prices on the server?** Never trust the client; one implementation guarantees UI/PDF/Excel agree.

**Q: How do you avoid floating-point errors?** Integer cents with BigInt; hand-parsed decimal strings; half-away-from-zero rounding; DB `numeric`.

**Q: Tell me about the PDF generator.** `pdf-lib` took ~60 ms (> 10 ms budget). I measured, then wrote a ~200-line writer using PDF's built-in Helvetica with precomputed character widths for layout; now ~5 ms. Validated with an independent parser and by rendering pages to images.

**Q: What's inside a PDF?** Objects (catalog, pages, fonts, content streams, images), a cross-reference table with byte offsets, a trailer.

**Q: Limitations of your PDF?** Latin-1 only; no transparent PNG/WebP embedding; no icons.

**Q: How do you prevent Excel formula injection?** Inline strings, apostrophe prefix for `= + - @`, XML escaping.

**Q: How does emailing avoid duplicates?** Idempotency key claimed in a unique column before calling Resend.

**Q: A production bug with email?** "Illegal invocation": storing `fetch` as a property and calling it as a method throws on Workers. My tests used a fake sender so they passed. Fix + a test that emulates the runtime rule. Lesson: test the real adapter.

---

## 8. Testing & quality
**Q: Your test strategy?** Pyramid: unit (money/PDF/email), HTTP integration against real Postgres semantics (PGlite), frontend component + guard tests, plus manual browser E2E.

**Q: Why PGlite?** Real SQL behaviour (constraints, transactions, jsonb) without infrastructure; fast and deterministic.

**Q: How do you test security?** Dedicated tests: unauthenticated access, cross-tenant access, forged/expired tokens, CSRF, injection strings, upload abuse, rate limits, route enumeration.

**Q: A flaky test you fixed?** Fixed-window rate limiter tests failed when a clock-minute boundary fell mid-test. Fix: send > 2× the limit so one window must exceed it — deterministic.

**Q: What does CI do?** typecheck, lint, tests, secret scan, `npm audit`, build, Worker bundle dry-run.

**Q: Code coverage?** Not measured numerically; I focus on behaviours and security properties. I'd add coverage reporting next.

---

## 9. DevOps & operations
**Q: How do you deploy?** Frontend: `git push` → Render builds static files. Backend: `wrangler deploy`. DB changes apply automatically on first use.

**Q: Why auto-migration inside the app?** Manual runs kept failing for the owner and a missed migration caused an outage. Idempotent additive SQL makes it safe; trade-off: the app role needs DDL rights.

**Q: Rollback strategy?** `wrangler rollback`, Render rollback; migrations are additive so old code still works.

**Q: Monitoring?** `/health/live` for uptime, `wrangler tail`, audit table, provider dashboards. Avoid polling `/health/ready` (wakes Neon).

**Q: How do you manage secrets in CI/CD?** Not in the repo; Cloudflare holds runtime secrets; CI has none (the scanner enforces it).

**Q: Why not ping the DB to keep it warm?** Neon free has ~100 compute-hours/month; always-on would exhaust it in ~2 weeks.

---

## 10. Behavioural (STAR) stories — pick 3
1. **Constraint-driven design (10 ms CPU).** *Situation:* PDF and password hashing blew the free-plan budget. *Task:* keep it free and secure. *Action:* measured, moved hashing to the browser, wrote a lightweight PDF/Excel writer. *Result:* 300 ms → 2.5 ms and 60 ms → 5 ms.
2. **Debugging production with only logs.** *S:* every request returned a generic error. *T:* find the cause without exposing secrets. *A:* added safe, targeted logging (error *type* then scrubbed message), used `wrangler tail`, found an empty secret and a too-short key. *R:* fixed; added a config check and docs.
3. **Owning a regression.** *S:* my search-and-replace broke API paths and lists went empty. *A:* reproduced, fixed in two layers, added guard tests that fail if reintroduced, and told the user plainly. *R:* class of bug prevented.
4. **Security by evidence.** *S:* concern about "vibe-coded" insecurity. *A:* researched OWASP + checklists, implemented deny-by-default, scanner, headers, rate limits; wrote tests that enumerate routes. *R:* verifiable security posture, 0 audit findings.

---

## 11. Honest weaknesses & what I'd do next
| Weakness | Plan |
|---|---|
| No MFA | TOTP via WebCrypto + recovery codes |
| No browser E2E suite | Playwright against the offline dev server |
| Hand-rolled UI (no design system) | adopt Tailwind/shadcn or a tokens package |
| Latin-1-only PDF | embed a subset font on a paid plan / server queue |
| Per-user limiter is per-instance | Durable Objects / Rate Limiting binding |
| No email retry/bounce handling | Cloudflare Queues + Resend webhooks |
| Optimistic concurrency absent | version column + `If-Match` for non-draft edits |
| CSP `unsafe-inline` | nonce/hash-based CSP with a custom build step |

## 12. Questions *you* can ask
"How do you decide between building and buying?" · "What does your incident process look like?" · "How do you balance shipping speed with security reviews?" · "What would a great first 90 days look like?"

## 13. Numbers to quote
92 tests (79 + 13) · 231 KiB Worker bundle (limit 3 MB) · PDF ≈ 5 ms · password verify ≈ 2.5 ms · 600,000 PBKDF2 rounds · 15-min access / 14-day refresh · 100k req/day free limit · 0 `npm audit` findings · 3 migrations · 16 tenant-isolation operations tested · 9 public routes.

## 14. 20 rapid-fire one-liners
1. *Static vs dynamic site?* Pre-built files vs generated per request.
2. *Cookie vs localStorage for tokens?* Cookie + HttpOnly is safer against XSS.
3. *401 vs 403?* Not authenticated vs authenticated but not allowed.
4. *PUT vs POST?* Replace a known resource vs create/perform an action.
5. *Idempotent?* Repeating gives the same result.
6. *Index trade-off?* Faster reads, slower writes, more storage.
7. *Hash vs encrypt?* One-way vs reversible.
8. *Salt?* Random per-password value defeating rainbow tables.
9. *CORS vs CSRF?* Who may *read* cross-origin vs who can *cause* actions.
10. *JWT downside?* Can't be revoked unless you also check server-side state.
11. *Transaction ACID?* Atomic, Consistent, Isolated, Durable.
12. *Why UUID?* Unguessable, generate anywhere.
13. *N+1?* One query per row instead of one for all.
14. *Cold start?* Startup delay of a serverless function.
15. *Rate limiting algorithm used?* Fixed window.
16. *Why BigInt for money?* Exact integers, no overflow.
17. *What is CSP?* Header restricting what the page may load/run.
18. *Why parameterised queries?* Data can never become code.
19. *What is k-anonymity (HIBP)?* Send a hash prefix; the server can't tell which password.
20. *What does "deny by default" mean?* Forbidden unless explicitly allowed.

## Added 2026-12-01
21. *Why switch from archive to hard delete?* The free DB is 512 MB and hidden rows still cost space. Safety comes from confirmations, explicit `cascade`/`force` flags, and quotations storing their own item copies.
22. *How do you stop bots filling a free database?* Layers: invite/closed mode, user cap, disposable-email block, Turnstile, rate limits, verified-email-to-send, per-account quotas, unverified-account cleanup, admin disable/delete.
23. *How is the admin protected?* Env allow-list (`ADMIN_EMAILS` secret) **and** verified email **and** a valid session; others get 404; admins cannot be disabled from the UI; the routes are in the deny-by-default test.
24. *Why store invite codes hashed?* Same reason as passwords: a DB leak must not reveal usable codes; they are shown once.
25. *How do toasts work without every page calling them?* A central event from the API wrapper, a mapping table, a provider; screens can override and the provider de-duplicates.
26. *What caused the corrupt Excel file?* An unescaped `&` in an XML defined name; fixed by escaping and guarded by a validator test. Lesson: escape every XML string.
27. *How did you make a custom domain easy?* The same-site `/api` rewrite keeps cookies first-party, and the Worker allow-list already contains the domain.
28. *How do you preview unsaved settings safely?* A POST with a Zod-validated partial override, sample data only, `no-store`, opened as a blob in a new tab (the CSP forbids framing).
29. *How do you keep migrations safe on a live DB?* Additive, idempotent SQL embedded into the Worker and applied by `ensureSchema()`.
