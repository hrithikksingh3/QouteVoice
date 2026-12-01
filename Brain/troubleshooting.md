# Troubleshooting — symptom → cause → fix

**Always start here:** `cd apps\worker` then `npx wrangler tail quotevoice-api --format pretty`, reproduce the problem, read the log line.

| Symptom | Likely cause | Fix |
|---|---|---|
| Every API call returns `INTERNAL_ERROR`; log: `JWT_KEY must be at least 32 bytes` | secret missing/short | `node -e "process.stdout.write(require('crypto').randomBytes(64).toString('base64url'))" \| npx wrangler secret put JWT_KEY` |
| `/health/ready` is 503; log: `not a valid URL (connection string: )` | `DATABASE_URL` saved empty | set it by pipe from an env var (see [deploy](deploy.md)) |
| `/health/ready` 503 with `NeonDbError` | wrong/rotated password, or Neon paused | check URL, open Neon console |
| Register fails, log: `null value in column … violates not-null` | database created by the old .NET app lacks defaults | deploy the current Worker (auto-applies migration 0002) |
| "An account with this email already exists" | really exists (old accounts live in the same DB) | **Forgot password** |
| Lists say "We couldn't find that item" | API path with trailing slash on an old Worker | deploy current Worker (tolerates it); current frontend doesn't send it |
| "Preview & generate" → 404 | old frontend linking to `/quotations/<id>` | deploy current frontend |
| Login works, next request 401 | cookie not surviving the rewrite | custom same-site domain (see [deploy](deploy.md)) |
| 403 "could not be verified" | `ALLOWED_ORIGINS` doesn't equal the site origin | fix exactly, redeploy |
| No email arrives; log `Provider rejected … (422)` | recipient domain `example.com`/invalid | use a real address |
| No email; log `Provider rejected … (403)` | sender domain not verified | verify domain in Resend |
| No email; log `Resend is not configured` | secrets empty | set `RESEND_API_KEY`, `RESEND_FROM` |
| Log: `Illegal invocation` | calling `fetch` as a method | already fixed; keep the wrapper in `email.ts` |
| PDF missing the logo | PNG with transparency / WebP | re-upload through the app (converted to JPEG) |
| PDF shows `?` | characters outside Latin-1 | known limit of core fonts |
| `exceeded CPU` | free-plan 10 ms | find the route in the log; reduce work |
| Deploy: `KV namespace '…' is not valid` | placeholder id | `wrangler kv namespace list` → paste real id |
| `wrangler tail` → "Required Worker name missing" | wrong folder | `cd apps\worker` or `wrangler tail quotevoice-api` |
| Windows `set X=… <…>`: "syntax incorrect" | `< >` special in cmd | `set "X=… <…>"` |
| Render build fails | Node version / lockfile | check Render logs; `NODE_VERSION` 20 |
| Local port in use | old dev server | stop it by port (PowerShell) |
| Tests "flaky" around minute changes | fixed-window limiter | tests already send > 2× limit; don't reduce |

## A debugging recipe (works for almost anything)
1. **Reproduce** with the smallest example (curl or the browser).
2. **Read the log** (`wrangler tail`) — look for the exception *type* and request id.
3. **Isolate the layer:** is it the browser (network tab), the rewrite (call the Worker URL directly), the Worker (log), or the DB (`/health/ready`)?
4. **Write a failing test** that reproduces it.
5. **Fix**, see the test pass, run the whole suite.

## Added 2026-12-01
| Symptom | Cause | Fix |
|---|---|---|
| Excel says "We found a problem with some content" | (fixed) print-area name had an unescaped `&` | redeploy; `test/xlsx.test.ts` guards it |
| "Registration is currently closed / user limit" | signup mode or `MAX_USERS` | Admin → Sign-up control |
| "That invitation code is not valid" | used up, expired, mistyped | create a new code in Admin |
| "Please verify your email before sending" | `EMAIL_NOT_VERIFIED` | Settings → Account & security → resend link |
| "You have reached the limit of N …" | per-account quota | delete unused items or raise `QUOTA_*` |
| Deleting a client asks twice | it has quotations; the second dialog confirms deleting them too | expected |
| No **Admin** link | `ADMIN_EMAILS` unset, or email not verified | set the secret, verify email, sign in again |
| Custom domain: login does not persist | origin missing / old cookies | check `ALLOWED_ORIGINS`, redeploy Worker, clear cookies |
| Preview PDF opens a blank tab | pop-up blocker | allow pop-ups for the site |
| No toast appeared | message is intentionally silent (autosave, live pricing) | see `lib/notify.ts` rules |
