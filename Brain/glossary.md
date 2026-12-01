# Glossary — every term, in plain English

Read this once, then use it as a dictionary. Terms are grouped by topic. The 🏪 *restaurant analogy*: the **browser** is the customer, the **frontend** is the menu and dining room, the **API** is the waiter, the **database** is the kitchen's pantry.

## The web basics
| Term | Meaning |
|---|---|
| **Frontend** | The part users see and click (pages, buttons). Here: `apps/web`. |
| **Backend / API** | The part that holds the rules and talks to the database. Here: `apps/worker`. The frontend asks it questions over HTTP. |
| **HTTP request / response** | A message from browser to server ("GET me my clients") and the reply. |
| **Status codes** | 200 OK · 201 Created · 204 No Content · 400 bad input · 401 not logged in · 403 forbidden · 404 not found · 409 conflict · 413 too large · 429 too many requests · 500 server error. |
| **JSON** | Text format for data: `{"name":"Priya"}`. The API speaks JSON. |
| **REST** | A style of API where URLs are nouns (`/clients/123`) and the HTTP verb is the action (GET read, POST create, PUT replace, DELETE remove). |
| **Static site** | Files (HTML/JS/CSS) that are pre-built and just served. No server code runs. Cheap, fast, can't "sleep". |
| **Cookie** | A small value the browser stores and sends back automatically. We keep login sessions in cookies. |
| **Origin** | scheme + host + port, e.g. `https://quotevoice.onrender.com`. Browsers treat different origins as different "sites". |
| **CORS** | Browser rule that stops a web page from calling another origin's API unless that API allows it. |
| **Rewrite / proxy** | The static host quietly forwards `/api/*` to the Worker, so the browser thinks it is all one site. |

## Auth & security words
| Term | Meaning |
|---|---|
| **Authentication** | Proving *who you are* (login). |
| **Authorization** | Deciding *what you may do* (can you see this quotation?). |
| **Session** | "You are logged in" remembered across requests. |
| **JWT** | A signed token: a small JSON with a signature so it can't be forged. Our *access token* is a JWT (15 minutes). |
| **Refresh token** | A long-lived random token (14 days) used to get a new access token. Stored hashed in the DB, single use. |
| **Hash** | One-way scramble: easy to compute, impossible to reverse. We store hashes, never passwords. |
| **Salt** | Random extra text mixed in before hashing so equal passwords don't give equal hashes. |
| **KDF / PBKDF2** | "Key derivation function": deliberately slow hashing (600,000 rounds) so guessing passwords is expensive. |
| **XSS** | Attacker gets *their JavaScript* to run on your page. Defended by escaping output + CSP. |
| **CSRF** | A malicious site makes your browser send a request to our API using your cookie. Defended by SameSite cookies + a custom header + origin check. |
| **SQL injection** | Attacker smuggles SQL through an input. Defended by *parameterised queries* (we never glue strings into SQL). |
| **IDOR / BOLA** | "Insecure direct object reference": guessing another user's ID in a URL. Defended by always filtering by the logged-in user's id. |
| **SSRF** | Tricking the server into fetching internal URLs. We never fetch user-supplied URLs. |
| **CSP** | Content-Security-Policy: a header telling the browser which scripts/images/connections are allowed. |
| **HSTS** | Header that forces HTTPS. |
| **Rate limiting** | Refusing too many requests in a time window (stops brute force). |
| **CAPTCHA / Turnstile** | A "prove you're human" check. Turnstile is Cloudflare's free, privacy-friendly one. |
| **k-anonymity** | Checking a password against a breach list by sending only the first 5 characters of its hash — the service can't tell which password you meant. |
| **Deny by default** | Everything is forbidden unless explicitly allowed. |
| **Audit log** | A permanent diary of important actions (who logged in, who deleted what). |

## Data & backend words
| Term | Meaning |
|---|---|
| **Database** | Organised storage. Ours is **PostgreSQL** ("Postgres"), hosted by **Neon**. |
| **Table / row / column** | Spreadsheet-like: `Clients` table, one row per client, columns like `Name`. |
| **Primary key** | A column that uniquely identifies a row (`Id`). We use **UUIDs** (random 128-bit ids). |
| **Foreign key** | A column pointing to another table's row (`Quotations.ClientId → Clients.Id`). |
| **Index** | A lookup shortcut (like a book index) that makes searches fast. |
| **Constraint** | A rule the database enforces (unique email, not-null). |
| **Transaction** | A group of changes that all succeed or all fail together. |
| **Migration** | A versioned SQL script that changes the database structure safely. |
| **Idempotent** | Doing it twice has the same effect as once. Our migrations and email sending are idempotent. |
| **Soft delete** | Mark a row deleted (`DeletedAt`) instead of removing it. |
| **ORM** | A library that maps tables to objects. We *don't* use one — we write SQL directly (see decisions). |
| **Validation** | Checking input is acceptable. We use **Zod** schemas on the server. |
| **Middleware** | Code that runs before your route handler (check login, add headers). |
| **Cold start** | Delay when a serverless function starts from nothing. Workers have almost none. |
| **Isolate** | One running instance of a Worker (very lightweight). |
| **KV** | Key-value storage: look up a value by a name. We store logos there. |
| **CPU time** | Time spent actually computing (not waiting for network). Free Workers allow ~10 ms per request. |

## Money words
| Term | Meaning |
|---|---|
| **Minor units / cents** | Money as whole numbers (₹10.50 = 1050). Avoids floating-point errors like 0.1+0.2. |
| **BigInt** | JavaScript's arbitrary-size integer. Used so big totals never lose precision. |
| **Rounding rule** | "Half away from zero" to 2 decimals (1.005 → 1.01). |
| **Server-authoritative** | The server's calculation is the truth; the browser only displays it. |

## Frontend words
| Term | Meaning |
|---|---|
| **React** | UI library: you describe the screen as functions of data. |
| **Next.js** | Framework around React (routing, build). We use it only to *produce static files*. |
| **Component** | A reusable piece of UI (`SearchBar`, `StatusBadge`). |
| **State** | Data that changes as the user interacts (`useState`). |
| **Hook** | React function like `useEffect` (run code after render). |
| **Hydration** | React "waking up" a pre-built page in the browser. |
| **Debounce** | Wait until typing pauses before acting (live search waits 400 ms). |
| **Static export** | `next build` producing plain files in `apps/web/out`. |

## DevOps words
| Term | Meaning |
|---|---|
| **CI** | Automatic checks on every push (tests, lint, build). |
| **Secret** | A private value (DB password, signing key). Never in git. |
| **Environment variable** | A named setting supplied outside the code. |
| **Dependabot** | GitHub bot that opens pull requests to update dependencies. |
| **Free tier** | The no-cost plan of a cloud service, with limits. |

## Added 2026-12-01
| Term | Meaning |
|---|---|
| **Hard delete** | Really removing rows (vs soft delete = hiding them). |
| **Cascade** | Deleting a parent also deletes its children (client → quotations). |
| **Toast** | A small temporary message that confirms or reports an action. |
| **Quota** | A per-account limit on how many items one user may store. |
| **Invite code** | A secret code needed to register when sign-up is invite-only. |
| **Disposable email** | A throw-away address from a temporary-mailbox service. |
| **Cron trigger** | A schedule that runs code automatically (daily clean-up). |
| **CNAME** | A DNS record pointing one name to another (custom domain → Render). |
| **First-party cookie** | A cookie set by the same site the user is visiting (the `/api` rewrite keeps it so). |
| **PO number** | The client's purchase-order/reference, shown on the PDF. |
