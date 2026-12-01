# Learning path — master this codebase in 7 days

Each day: **read** (the Brain page), **open** (the code), **do** (a small exercise). Two hours a day is enough.

## Day 1 — The big picture
- **Read:** [README](README.md), [architecture](architecture.md), [glossary](glossary.md).
- **Do:** run the app offline: `npm run dev:local --workspace=@quotevoice/worker` and `NEXT_PUBLIC_API_URL=http://localhost:8787/api/v1 npm run dev --workspace=@quotevoice/web`. Register, make a quotation, download the PDF. Draw the architecture diagram from memory.

## Day 2 — Database
- **Read:** [database architecture](database%20architecture.md).
- **Open:** `apps/worker/migrations/0001…0003`.
- **Do:** list every table and say who owns it. Answer: *why is `QuotationItem` a copy and not a link to `Deliverables`?* (snapshots).

## Day 3 — The API
- **Read:** [api architecture](api%20architecture.md), [backend code tour](backend%20code%20tour.md).
- **Open:** `src/app.ts` (middleware order), then `routes/catalog.ts` (the simplest route file).
- **Do:** add a debug `console.log` in one route and watch it in `wrangler tail` or the local server.

## Day 4 — Login & security
- **Read:** [authentication](authentication.md), [security](security.md), [threat model](threat%20model.md).
- **Open:** `src/security.ts`, `src/routes/auth.ts`, `apps/web/lib/kdf.ts`.
- **Do:** trace the register flow on paper: password → derived key → hash → cookies. Explain why the server never sees the password.

## Day 5 — Money, PDF, Excel, email
- **Read:** [quotation engine](quotation%20engine.md), [pdf](pdf%20generation.md), [excel](excel%20generation.md), [email](email%20system.md).
- **Open:** `src/money.ts`, `src/documents/pdf.ts`.
- **Do:** compute by hand: 2×15,000 + 3×4,000 + 1×8,000, discount 5,000, tax 18% → 53,100. Then run `test/money.test.ts`.

## Day 6 — Frontend
- **Read:** [frontend architecture](frontend%20architecture.md).
- **Open:** `apps/web/lib/api.ts`, `components/Shell.tsx`, `app/quotations/page.tsx`.
- **Do:** change the debounce time of the search box and see the effect.

## Day 7 — Tests, deploy, interviews
- **Read:** [testing](testing.md), [deploy](deploy.md), [scaling and capacity](scaling%20and%20capacity.md), [interview questions](interview%20questions.md).
- **Do:** run `npm test`. Break one rule on purpose (e.g. remove a `"UserId"=$1` filter) and watch which test fails — that is the "tenant isolation" test earning its keep. Then record yourself giving the 2-minute pitch from the interview page.

## Self-check: can you answer these without notes?
1. What happens, step by step, when I press *Register*?
2. Where do prices get calculated and why not in the browser?
3. How does the app prevent user A reading user B's quotation?
4. Why is the PDF generator hand-written?
5. What happens if I click *Send* twice?
6. What are the three biggest limits of the free tier and what breaks first?
