# Frontend architecture — `apps/web`

## 1. What it is
A **Next.js 15 / React 19 / TypeScript** app that is built into **plain static files** (`output: "export"` → `apps/web/out`). Render serves those files from a CDN. There is **no Node server** in production — which is exactly why it can't "sleep" and costs nothing.

> **Interview angle:** "Why Next.js if it's static?" — for file-based routing, TypeScript, bundling and dev experience; we simply don't use server features (they are incompatible with static hosting).

## 2. Pages (each folder = a URL)
| URL | File | Purpose |
|---|---|---|
| `/` , `/privacy`, `/terms` | `app/page.tsx`, `app/privacy`, `app/terms` (+ `components/public/PublicChrome.tsx`, `app/landing.css`) | public marketing and legal pages, scoped under `.lp` so they never touch the app UI |
| `/login`, `/register` | `app/login`, `app/register` → `components/AuthForm.tsx` | sign in / create account (key derivation, breach check, strength meter, optional Turnstile) |
| `/forgot-password`, `/reset-password`, `/verify-email` | → `components/RecoveryForm.tsx` | account recovery; token comes from the URL **fragment** |
| `/dashboard` | `app/dashboard/page.tsx` | KPIs, win rate, 6-month chart, recent items |
| `/quotations` | `app/quotations/page.tsx` | search, status chips, sort, totals, duplicate, CSV export |
| `/quotations/new` | `app/quotations/new/page.tsx` | the **builder** (autosaving draft, server-calculated totals) |
| `/quotations/view?id=…` | `app/quotations/view/page.tsx` | preview, download PDF/Excel, send email, change status, history |
| `/clients` | `app/clients/page.tsx` | directory with search, sort, counts |
| `/packages` | `app/packages/page.tsx` | reusable bundles |
| `/settings` | `app/settings/page.tsx` + `components/settings/*` | 7 tabs: business, defaults, PDF, email templates, services, platforms, account & security |

> Why `/quotations/view?id=…` and not `/quotations/<id>`? A static export can't pre-build pages for ids that don't exist yet, so the id travels in the query string. (A link to the old route once caused a 404 — now guarded by a test.)

## 3. How data moves
```mermaid
flowchart LR
  P["Page component<br/>(useState / useEffect)"] -->|"api('/clients?...')"| A["lib/api.ts"]
  A -->|"fetch + cookie + CSRF header"| API["/api/v1/... (Worker)"]
  API -->|JSON| A --> P
  A -.->|"401? refresh once, retry"| API
  A -.->|"error → ApiError(code)"| E["lib/errors.ts<br/>friendly message"]
```
- **`lib/api.ts`** is the *only* place that calls `fetch`. It adds credentials and the `X-QuoteVoice-Request` header, retries once after refreshing an expired session, and converts failures into `ApiError`.
- **State:** plain React `useState`/`useEffect`. No Redux/React-Query: each page owns a small amount of server data and fetches it directly. (Trade-off: no shared cache; fine at this size. See interview notes.)
- **Debounced live search:** typing waits 400 ms, then queries. The **Search button / Enter** applies immediately.

## 4. Reusable pieces
| Component | Job |
|---|---|
| `Shell.tsx` | the logged-in frame: sidebar, top bar, "Developed by Hritik" credit, session check, sign-out |
| `SearchBar.tsx` | icon + input + clear (×) + **Search** button |
| `StatusBadge.tsx` | colour-coded status pill (text always present — colour isn't the only signal) |
| `ToastProvider.tsx` | success/error toasts |
| `EditorDialog.tsx` | accessible modal (native `<dialog>`) |
| `ClientEditor`, `DeliverableEditor`, `SocialSettings` | forms in dialogs |
| `PasswordMeter.tsx`, `Turnstile.tsx` | strength bar; bot check widget |
| `settings/*` | the four new settings tabs |

## 5. Browser-side security & privacy code (`lib/`)
| File | What it does |
|---|---|
| `kdf.ts` | PBKDF2-SHA256 ×600,000 → 256-bit key. The server never sees the password. |
| `breach.ts` | Have-I-Been-Pwned range check using k-anonymity (sends 5 hash chars). Fails open. |
| `strength.ts` | tiny strength estimator (length matters most). |
| `image.ts` | shrinks/flattens a chosen logo to ≤512 px JPEG before upload (so PDFs can embed it without server-side decoding). |
| `template.ts` | fills `{number}`, `{client}`… in e-mail templates. |
| `brand.ts` | the developer credit: **one place** to set the LinkedIn URL. |
| `errors.ts` | error code → friendly sentence. |

## 6. Styling
Three plain CSS files: `globals.css` (base), `theme.css` (design: sidebar, auth pages, buttons, tables), `ui.css` (search, chips, status colours, KPI cards, settings controls). No CSS framework — small, fast, no build step. Design tokens (`--ink`, `--purple`, `--line`) live at the top of `theme.css`.

## 7. Accessibility
Real `<label>`s, `role="search"` on the search form, `aria-live` for the strength meter, `aria-pressed` on filter chips, visible focus rings, `sr-only` text for icon-only table headers, native `<dialog>` modals, `prefers-reduced-motion` respected.

## 8. Build & deploy
`npm run build:web` → `apps/web/out`. Security headers (CSP etc.) are set by **Render** (`render.yaml`) because a static export can't set headers itself. `NEXT_PUBLIC_*` variables are baked in at build time.

## 9. Testing
`tests/web/forms.test.cjs` renders real components with a fake API (react-test-renderer) and also contains two **guard tests**: every `href`/`router.push` must point at an existing page, and API paths must never end with a slash. `kdf.test.cjs` pins the key-derivation vector shared with the backend tests.

## Added 2026-12-01 — feedback layer
- **Toasts**: `api.ts` fires a `quotevoice:mutation` event for every non-GET call (success or failure). `ToastProvider` listens, maps it to a friendly sentence with `lib/notify.ts` (`describeMutation`; `null` = silent for autosave/pricing), waits 450 ms and drops it if a screen already called `toast()` itself (no doubles). Top-right, 5 s, countdown bar, dismissible, `aria-live`.
- **Confirmations**: `ConfirmProvider` / `useConfirm()` returns a Promise of boolean from a native `<dialog>` (focus trap, Esc cancels). Used for every delete; without a provider (tests) it falls back to `window.confirm`.
- **Errors**: `ApiError(status, path, code, details)`; `lib/errors.ts` turns codes (`QUOTA_EXCEEDED`, `CLIENT_HAS_QUOTATIONS`, `SERVICE_IN_USE`, `SIGNUPS_CLOSED`, …) into friendly text. The two "needs confirmation" 409s do not toast; the page asks and retries with `?cascade=1` / `?force=1`.
- New: `/admin` page, invite field on register (reads `/auth/signup-config`), quotation list checkboxes + bulk delete, PDF template picker with SVG thumbnails.
