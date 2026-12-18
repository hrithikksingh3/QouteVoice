# Changelog

## 0.1.0

Initial QuoteVoice foundation: auth/session rotation, scoped client/deliverable/quotation API, pricing engine, documents, email boundary, responsive dashboard, Docker, CI, and engineering documentation.


## 2026-11 — Free-tier re-platform
API ported from ASP.NET Core to a Cloudflare Worker (Hono, Neon, KV, Resend); frontend converted to a static export for Render; client-side password key stretching; own PDF/XLSX writers; Postgres-backed rate limiting; CI updated; old stack moved to `legacy/`.
- Fixed registration on databases created by EF Core (missing column defaults, migration `0002`); duplicate-email error is now specific and no longer masks other failures.
- Starter services per platform; signed-in rate limit; equal-height party cards in the PDF; offline `dev:local` server (PGlite).

## 2026-12 — Search, settings, security hardening, Brain rewrite
**Fixed**
- Lists (quotations/clients) showed "couldn't find that item": API paths had trailing slashes → Worker tolerates them, guard tests added.
- PDF: terms, payment terms, payment details and notes always start on their own page; cards equal height.
- "Preview & generate" 404 (stale link) and Resend "Illegal invocation" (email never sent).
- Registration on databases created by the old .NET app (missing defaults) and the misleading "email exists" message.

**Added**
- Visible **Search** button, status chips, sort, per-row totals, Duplicate and **CSV export** on Quotations; search/sort/counts on Clients.
- Settings: **Quotation defaults** (tax, validity, notes, sequential numbering), **PDF & documents**, **Email templates**, **Account & security** (change password, sign out everywhere, activity, data export, delete account).
- Dashboard: won value, win rate, pipeline, expiring soon, 6-month chart.
- "Developed by Hritik" credit with a configurable LinkedIn link.
- Automatic database migrations (`ensureSchema`), offline dev server.

**Security**
- Deny-by-default routing (all routes enumerated in a test), API CSP, optional Turnstile, breached-password check + strength meter, per-user rate limit, secret scanner in CI, Dependabot, Next.js upgraded (0 audit findings).

**Docs**
- Brain rewritten for beginners and interviews (glossary, code tours, authentication, scaling, interview Q&A).

## 2026-12-01 — Real delete, toasts, signup control, admin, PDF design
**Fixed**
- **Excel "We found a problem with some content… recover"**: the print-area defined name in `workbook.xml` contained an unescaped `&` (sheet name `Terms & Notes`). It is now XML-escaped (`esc()`), `styles.xml` gained the missing `cellStyles`/`dxfs`, and a test validates every XML part of the workbook with `fast-xml-parser`.

**Changed**
- **Archive → Delete.** Clients, services, packages, platforms, social profiles and quotations are now *permanently deleted* (the free Neon database is only 512 MB). A client that has quotations needs `?cascade=1`; a service used in packages needs `?force=1`; the UI asks first through a proper confirmation dialog. Quotations also have **bulk delete**.
- Account → **Storage** shows counts and can **purge** leftovers archived by older versions.

**Added**
- **Toast notifications** for every create/update/delete (central: `lib/notify.ts` + `api.ts` events + `ToastProvider`), and an accessible `ConfirmProvider` dialog.
- **Signup control**: open / invite-only / closed, a maximum number of users, invitation codes, disposable-email blocking, per-account quotas, "verified email required to send quotations".
- **Admin console** `/admin` (owner only, `ADMIN_EMAILS` secret): stats, signup settings, invites, users (disable / enable / delete), manual clean-up.
- **Daily cron** now also expires old quotations and removes stale unverified accounts.
- **PDF design**: 3 templates (Classic, Modern, Minimal), paper size, density, date and currency style, logo position/size, row numbers, platform tags, status watermark, custom title; **Preview PDF** with unsaved settings; **Reference / PO number** on quotations.
- **Custom domain ready**: `ALLOWED_ORIGINS` already lists `quotevoice.codersvoice.me` and `qoutevoice.codersvoice.me`.
- Migration `0004_admin_signup_pdf.sql`. Tests: 118 worker + 13 web.

## 2026-12-01 (later) — Branded e-mails
- New `apps/worker/src/emailTemplate.ts`: table-based HTML e-mails with inline styles (works in Gmail/Outlook/Apple Mail), a plain-text twin, a hidden preheader, a button plus a copy-paste link fallback. Every dynamic value is HTML-escaped, colours must match `#RRGGBB`, and only `https://` (or localhost) links become hrefs.
- Verify-email and reset-password mails now use the QuoteVoice look; quotation mails go out in the sender's business name and brand colour with a summary card (number, valid until, total). Tests: `test/emailTemplate.test.ts`.

## 2026-12-01 (later) — App icon and installable app (PWA)
- `Quotevoice.png` (repo root, the original artwork) was cut into `apps/web/public/`: `favicon.ico`, `apple-touch-icon.png`, `icons/icon-192|512.png` and `icons/maskable-192|512.png` (logo on a solid purple field so Android's circular/squircle masks never crop it).
- `public/manifest.webmanifest` (name, `start_url` `/dashboard/`, standalone display, theme colour, shortcuts) plus `metadata`/`viewport` in `app/layout.tsx` make browsers offer "Install app" with the logo. The sidebar/auth logo (`components/Brand.tsx`) now uses the same image.

## 2026-12-01 (later) — Responsive redesign
- New `apps/web/app/responsive.css` (loaded last). Mobile (<=760px): sticky top bar + app-style bottom tab bar (Home, Quotes, centred "+" button, Clients, More sheet for Packages/Settings/Admin/Sign out); tables become cards using `data-label` on cells; dialogs become bottom sheets; filter chips/tabs scroll sideways; inputs are 16px so iOS never zooms. Tablet (761–1099px): slim icon rail sidebar and two-column forms. Sidebar icons are now SVGs (`ICONS` in `components/Shell.tsx`).

## 2026-12-17 — Both domains ready
- Added `.in` origins (both spellings) to `ALLOWED_ORIGINS`, `robots.txt`, `sitemap.xml`, Open Graph/Twitter metadata and `NEXT_PUBLIC_SITE_URL`; origin guard test added.

## 2026-12 — Public launch pack
- Public landing page at `/` (replaces the redirect to the dashboard), plus `/privacy/` and `/terms/`; all static, indexable, in `sitemap.xml` / `robots.txt`. Public-site settings live in `apps/web/lib/site.ts` (`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CONTACT_EMAIL`). The privacy and terms text is a plain-language template and should be reviewed for your jurisdiction.
- Desktop profile access: the sidebar account block links to Business profile settings and the top bar has an account menu (Business profile, PDF & documents, Account & security, Admin, Sign out). The breadcrumb now names the current page. The in-app logo goes to `/dashboard/`.
- Dashboard "last 6 months" chart groups quotations by **issue date** (was creation date), so back-dated quotations land in the right month.
- README rewritten as a product page with real screenshots (`docs/screenshots/`) and a 40-second demo video (`docs/promo/quotevoice-promo.mp4`, generated from `docs/promo/promo.html`).

