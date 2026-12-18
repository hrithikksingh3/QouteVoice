<div align="center">

<img src="apps/web/public/icons/icon-192.png" alt="QuoteVoice logo" width="96" height="96" />

# QuoteVoice

**Send quotations that win the work.**
Build branded proposals in minutes, email them as PDF or Excel, and track every reply, all in one calm workspace.

[Live app](https://quotevoice.codersvoice.me) · [Watch the 40-second demo](docs/promo/quotevoice-promo.mp4) · [Documentation](Brain/README.md)

![Free to use](https://img.shields.io/badge/price-free-6654d9) ![Runs on free tiers](https://img.shields.io/badge/hosting-free%20tiers-4b21d6) ![Tests](https://img.shields.io/badge/tests-123%20passing-2ea44f)

<a href="docs/promo/quotevoice-promo.mp4"><img src="docs/screenshots/dashboard.png" alt="QuoteVoice dashboard with total quoted, won value, win rate and a six-month chart" width="900" /></a>

</div>

---

## Why QuoteVoice

Freelancers, creators and small studios lose hours rebuilding the same proposal in a spreadsheet or a design tool, then chase replies by email. QuoteVoice keeps your rates, clients and proposals in one place so a polished quotation takes minutes, not an evening, and you always know which ones are waiting on a yes.

## What you can do

| | |
|---|---|
| **Quotations in minutes** | Pick a client, add services or a ready-made package, and totals, discounts, tax and adjustments are calculated for you, exactly. Numbering and validity dates are automatic. |
| **A saved rate card** | Keep every service with its platform and rate once. Bundle services into packages with a bundle price and reuse them on any quotation. |
| **PDFs that look like you** | Three templates (Classic, Modern, Minimal), your logo and brand colour, A4 or Letter, spacing, date and amount formats, status watermark, amount in words, signature line and a **live preview** before you save. |
| **Excel as well** | Every quotation exports to a matching `.xlsx` workbook. |
| **Send from the app** | Email the PDF (and Excel) to your client in a branded message. Each send is logged against the quotation. |
| **Know where you stand** | A dashboard shows total quoted, won value, what is waiting for a reply, expiring quotations, win rate and a six-month trend. |
| **Clients and history** | Search, filter by status, sort, bulk-delete and duplicate. Open any past quotation in a click. |
| **Phone and tablet ready** | A real mobile layout (bottom tab bar, card lists, one-tap actions) and a tablet icon rail. Install it to your home screen like an app. |
| **Private by design** | Your password is turned into a key in your browser and never sent in the clear. HttpOnly session cookies, CSRF protection, rate limits and breach-checked passwords. |
| **You stay in control** | Permanent delete for clients, quotations and more, plus an owner console for sign-up mode, invitation codes, user limits and clean-up. |

## Screenshots

### Build, send and track

<table>
<tr>
<td width="50%"><img src="docs/screenshots/builder.png" alt="Quotation builder" /><br/><sub><b>Builder.</b> Line items, packages, discount and tax with live totals.</sub></td>
<td width="50%"><img src="docs/screenshots/quotations.png" alt="Quotations list with status filters" /><br/><sub><b>Quotations.</b> Search, filter by status, sort and bulk actions.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/quotation-view.png" alt="Quotation preview with the send-to-client panel" /><br/><sub><b>Preview and send.</b> Download PDF or Excel, or email it to the client.</sub></td>
<td width="50%"><img src="docs/screenshots/clients.png" alt="Clients list" /><br/><sub><b>Clients.</b> Every contact with their quotation count.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/packages.png" alt="Packages" /><br/><sub><b>Packages.</b> Bundle services at a bundle price.</sub></td>
<td width="50%"><img src="docs/screenshots/settings-business.png" alt="Business and branding settings" /><br/><sub><b>Business and branding.</b> Logo, colour, defaults and terms.</sub></td>
</tr>
</table>

### Documents that look like you

<table>
<tr>
<td width="33%"><img src="docs/screenshots/pdf-classic.png" alt="Classic PDF template" /><br/><sub><b>Classic</b></sub></td>
<td width="33%"><img src="docs/screenshots/pdf-modern.png" alt="Modern PDF template" /><br/><sub><b>Modern</b></sub></td>
<td width="33%"><img src="docs/screenshots/pdf-minimal.png" alt="Minimal PDF template" /><br/><sub><b>Minimal</b></sub></td>
</tr>
</table>

<img src="docs/screenshots/settings-pdf.png" alt="PDF and documents settings with live preview" width="760" />

### On your phone

<table>
<tr>
<td width="33%"><img src="docs/screenshots/m-dashboard.png" alt="Dashboard on a phone" /></td>
<td width="33%"><img src="docs/screenshots/m-quotations.png" alt="Quotations on a phone" /></td>
<td width="33%"><img src="docs/screenshots/m-clients.png" alt="Clients on a phone" /></td>
</tr>
</table>

### Security and administration

<table>
<tr>
<td width="50%"><img src="docs/screenshots/settings-security.png" alt="Account and security settings" /><br/><sub><b>Account and security.</b> Verified email, password change, device sign-out.</sub></td>
<td width="50%"><img src="docs/screenshots/admin.png" alt="Owner admin console" /><br/><sub><b>Owner console.</b> Sign-up mode, invitations, user limits and storage.</sub></td>
</tr>
</table>

> The screenshots show a demo workspace (Studio Aurora) with sample data, captured from the real app.

## How it works

1. **Set up once.** Add your business name, logo, brand colour, services and default terms.
2. **Build a quotation.** Choose a client and line items. Totals, tax and numbering are automatic.
3. **Send and track.** Email a polished PDF, then mark it sent, accepted or rejected as the reply arrives.

## Built to run for free

QuoteVoice runs entirely on free tiers and stays online 24x7.

| Part | Tech | Where |
|---|---|---|
| `apps/web` | Next.js (static export), TypeScript | Render Static Site |
| `apps/worker` | Hono + Zod on Cloudflare Workers | Cloudflare (free) |
| Database | PostgreSQL (`apps/worker/migrations`) | Neon (free) |
| Logos | Workers KV | Cloudflare (free) |
| Email | Resend | free tier |
| `legacy/` | The previous ASP.NET Core API, kept for reference only | not deployed |

Design choices that make this possible are explained in [Brain/decisions.md](Brain/decisions.md):

- The Workers free plan allows about 10 ms of CPU per request, so password key-stretching runs in the browser, the PDF comes from a small purpose-built writer (core Helvetica fonts, JPEG / opaque-PNG logos) and the Excel file from a minimal OOXML writer.
- PDFs use Latin-1 text; characters outside it (for example Devanagari) print as `?` in the PDF. Excel is unaffected.

## Run it yourself

```powershell
npm install
copy apps\worker\.dev.vars.example apps\worker\.dev.vars   # fill DATABASE_URL and JWT_KEY
npm run db:migrate                                          # needs DATABASE_URL (env var or .dev.vars)
npm run dev                                                 # API :8787 + web :3000
```

No database at hand? `npm run dev:local --workspace=@quotevoice/worker` starts the API on an in-process PostgreSQL (PGlite) and prints emails to the console.

### Checks

```powershell
npm run typecheck; npm run lint:web; npm test; npm run build:web
```

`npm test` runs the Worker tests (123) against a real in-process PostgreSQL plus the web tests.

### Deploy

See [Brain/deploy.md](Brain/deploy.md): `npm run db:migrate`, `npm run deploy:worker`, then create the Render Blueprint from `render.yaml`. Custom domains (`quotevoice.codersvoice.me` and `.in`) are covered in Part F.

### Launching publicly

- **Sign-up control.** In the Admin console choose *open*, *invite only* or *closed*, and set a maximum number of users to protect the free tier.
- **Abuse protection.** Disposable email domains are blocked, accounts must verify their email before sending quotations, and sign-in and sending are rate limited per user.
- **Public pages.** `/` (landing), `/privacy/` and `/terms/` are indexable; the app itself is blocked in `robots.txt`. Set `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_CONTACT_EMAIL` when building, and have the privacy and terms text reviewed for your jurisdiction.

## Documentation

[Brain/README.md](Brain/README.md) is a beginner-friendly knowledge base covering architecture, security, operations, design decisions and interview questions, kept in step with the code.

## Credits

Designed and developed by **Hrithik**.
