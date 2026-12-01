# QuoteVoice Brain 🧠

> **Purpose of this folder:** after reading it you should be able to explain *any* part of QuoteVoice — frontend, backend, database, security, deployment, scaling — to a stranger or an interviewer, at the level of detail they ask for, and be able to point to the exact file where it lives.

It is written for a **fresher**: no jargon without an explanation (see the [Glossary](glossary.md)), plenty of pictures, and "interview angle" notes that tell you what an interviewer is really testing when they ask about each topic.

---

## 1. What is QuoteVoice? (the 30-second version)

QuoteVoice is a web app for **creators, freelancers and small agencies** who sell services to brands. Instead of writing quotations in Word or Excel, they:

1. save their **services and rates** (e.g. "Instagram Reel — ₹15,000"),
2. save their **clients**,
3. build a **quotation** (pick services, quantities, discount, tax),
4. download a professional **PDF** and **Excel** file, or **email** it to the client in one click,
5. track the quotation's **status** (Draft → Sent → Accepted …) on a dashboard.

Live at `https://quotevoice.onrender.com` (frontend) talking to a Cloudflare Worker (backend).

## 2. The whole system on one page

```mermaid
flowchart LR
  U([User's browser]) -->|"loads pages (static files)"| R["Render Static Site<br/>apps/web — Next.js export"]
  U -->|"/api/v1/... (same address, rewritten)"| W["Cloudflare Worker<br/>apps/worker — Hono + TypeScript"]
  R -.->|rewrite /api/* to| W
  W -->|SQL over HTTPS| N[("Neon PostgreSQL<br/>all business data")]
  W -->|read/write logos| K[("Workers KV<br/>logo images")]
  W -->|send email + attachments| E["Resend<br/>email provider"]
  W -.->|optional bot check| T["Cloudflare Turnstile"]
  U -.->|"breach check (only 5 chars of a hash)"| P["Have I Been Pwned"]
```

**Everything runs on free tiers and is always on** (no sleeping servers) — that was a hard requirement and it drove many design decisions (see [decisions](decisions.md)).

## 3. Repository map

```
quotevoice/
├── apps/
│   ├── web/        ← FRONTEND  (Next.js + React + TypeScript, built to static files)
│   └── worker/     ← BACKEND   (Cloudflare Worker: Hono + Zod + Neon driver)
│       ├── src/            application code
│       ├── migrations/     SQL that creates/changes the database
│       ├── test/           79 automated tests
│       └── dev/            offline dev server (in-memory database)
├── Brain/          ← THIS knowledge base
├── scripts/        ← helper scripts (migrate, embed migrations, secret scan, dev launcher)
├── tests/web/      ← frontend tests
├── legacy/         ← the OLD ASP.NET Core backend (kept for reference, not deployed)
├── render.yaml     ← how Render builds/serves the frontend + security headers
└── .github/        ← CI pipeline + Dependabot
```

## 4. How to read this Brain

| If you want to… | Read |
|---|---|
| Understand the idea in plain English | [architecture](architecture.md) → [glossary](glossary.md) |
| Learn the code in a week | [learning path](learning%20path.md) |
| Walk through the backend file by file | [backend code tour](backend%20code%20tour.md) |
| Walk through the frontend | [frontend architecture](frontend%20architecture.md) |
| Explain the database | [database architecture](database%20architecture.md) |
| Explain login & passwords | [authentication](authentication.md) |
| Explain security | [security](security.md), [threat model](threat%20model.md) |
| Explain money/pricing | [quotation engine](quotation%20engine.md) |
| Explain PDF / Excel / email | [pdf](pdf%20generation.md), [excel](excel%20generation.md), [email](email%20system.md) |
| Explain scale & limits | [scaling and capacity](scaling%20and%20capacity.md) |
| Prepare for an interview | [interview questions](interview%20questions.md) ⭐ |
| Run / deploy / fix it | [local setup](local%20setup.md), [deploy](deploy.md), [troubleshooting](troubleshooting.md) |

### All documents

**Understand:** [architecture](architecture.md) · [glossary](glossary.md) · [decisions](decisions.md) · [learning path](learning%20path.md) · [backend code tour](backend%20code%20tour.md) · [frontend architecture](frontend%20architecture.md) · [database architecture](database%20architecture.md) · [api architecture](api%20architecture.md) · [authentication](authentication.md) · [quotation engine](quotation%20engine.md) · [pdf generation](pdf%20generation.md) · [excel generation](excel%20generation.md) · [email system](email%20system.md)

**Secure:** [security](security.md) · [threat model](threat%20model.md) · [privacy](privacy.md) · [data retention](data%20retention.md)

**Operate:** [local setup](local%20setup.md) · [deploy](deploy.md) · [environment variables](environment%20variables.md) · [testing](testing.md) · [monitoring](monitoring.md) · [troubleshooting](troubleshooting.md) · [incident response](incident%20response.md) · [backup and recovery](backup%20and%20recovery.md) · [scaling and capacity](scaling%20and%20capacity.md) · [production checklist](production%20checklist.md) · [admin guide](admin%20guide.md) · [contributing](contributing.md)

**Use & prepare:** [user guide](user%20guide.md) · [interview questions](interview%20questions.md) · [prompt compliance audit](prompt%20compliance%20audit.md) · [changelog](changelog.md)

## 5. Five facts to memorise

1. **Two deployables:** a static frontend (Render) and an API (Cloudflare Worker). Nothing else runs.
2. **One database:** PostgreSQL on Neon. Money is `numeric(18,2)`; all math happens on the server in integer cents (BigInt).
3. **The password never leaves the browser.** The browser stretches it (PBKDF2, 600,000 rounds) into a key; the server only sees and stores a hash of that key.
4. **Deny by default:** every API route needs a login except a short, tested allow-list.
5. **The 10 ms rule:** Cloudflare's free plan gives each request ~10 ms of CPU. That is why PDF/Excel are hand-written lightweight generators and password stretching happens in the browser.
