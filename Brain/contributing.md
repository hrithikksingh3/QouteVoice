# Contributing — how to change the code safely

## The rules (short)
1. **Server decides.** Prices, permissions and status rules live on the server. The browser only displays.
2. **Every query is scoped:** `WHERE "UserId" = $1` (the user from the token). Never take a user id from the request.
3. **Parameterised SQL only** (`$1, $2`). Never build SQL with template strings from user input.
4. **Validate with Zod** at the edge; bound lengths and ranges.
5. **New route = protected by default.** Only add to `PUBLIC_ROUTES` if it truly must be public (and update the public-route test).
6. **Migrations are additive and idempotent** (`IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`). Never edit an applied migration; add a new file.
7. **Mind the 10 ms CPU budget** — no heavy libraries or loops on request paths.
8. **No secrets in code, logs or the frontend.** Run `npm run check:secrets`.
9. **Errors are generic to users, detailed (type only) in logs.**
10. **Tests with every change**, including a failing-first test for bugs.

## Workflow
```powershell
git checkout -b feature/short-name
# edit code …
npm run typecheck ; npm run lint:web ; npm test ; npm run check:secrets
npm run build:web                      # before touching frontend routing
git add -A ; git commit -m "What and why"
git push -u origin feature/short-name  # open a pull request; CI must be green
```

## Adding an API endpoint (checklist)
- [ ] SQL migration if the schema changes (`apps/worker/migrations/000N_name.sql`)
- [ ] Zod schema in `schemas.ts`
- [ ] Handler in the right `routes/*.ts` file (scoped by `UserId`, audit event for important actions)
- [ ] Documented in `Brain/api architecture.md`
- [ ] HTTP test(s) in `test/`, including "another user gets 404"
- [ ] Frontend calls it through `lib/api.ts` (path **without** trailing slash)

## Adding a page (checklist)
- [ ] `apps/web/app/<name>/page.tsx` (static export: no dynamic route segments — use `?id=`)
- [ ] Wrap in `<Shell>`; loading, empty and error states
- [ ] Links use `/path/` style; the link-integrity test will fail on dead links
- [ ] Keyboard/label accessibility; works at phone width

## Style
TypeScript strict · small functions · comments explain *why*, not *what* · names over comments · no dead code.

## Reviewing a PR (what to look for)
Missing `UserId` filter · string-built SQL · new public route · unvalidated input · secrets/PII in logs · heavy CPU work · missing tests · breaking API change.
