# Authentication — how login works (and why it is built this way)

## 1. The idea in one paragraph
When you type your password, **your browser** turns it into a long random-looking key using a deliberately slow function (PBKDF2, 600,000 rounds). Only that key is sent to the server. The server hashes the key once more and stores it. So even the server — and anyone who steals the database — never sees your password, and each password guess an attacker makes costs 600,000 rounds of work.

## 2. Why not do it the normal way?
The normal way is: send the password, hash it on the server with bcrypt/Argon2. On **Cloudflare's free plan a request may use only ~10 ms of CPU**, and a strong server-side hash takes 100–300 ms (we measured ~300 ms for PBKDF2 at 100k rounds). So we **move the slow part to the user's device** (it has plenty of CPU) and keep the server's part fast (~2 ms). This is the same idea password managers like Bitwarden use.

## 3. Registration
```mermaid
sequenceDiagram
  participant U as User
  participant B as Browser (AuthForm + kdf.ts)
  participant W as Worker (routes/auth.ts)
  participant D as Database
  U->>B: name, email, password
  B->>B: password strength + breach check (HIBP, 5 hash chars only)
  B->>B: key = PBKDF2(password, salt=SHA256("quotevoice:v1:"+email), 600,000 rounds)
  B->>W: POST /auth/register {email, displayName, password: key}
  W->>W: rate limit (IP + email), Zod validation (key must be 43 base64url chars)
  W->>D: email already exists? → 409 EMAIL_IN_USE
  W->>W: stored = "v2$" + randomSalt + "$" + SHA256(salt:key)
  W->>D: BEGIN: insert User, Profile, audit USER_REGISTERED, RefreshSession COMMIT
  W-->>B: 201 + Set-Cookie qv_access (15 min) + qv_refresh (14 days)
```

## 4. Login
Same derivation in the browser → `POST /auth/login`. The server:
1. rate-limits (per IP **and** per email),
2. looks up the user; if missing it still does equal work (no timing leak),
3. refuses if the account is **locked** (8 wrong tries → 15 minutes),
4. compares hashes in **constant time**,
5. on success resets the counter, writes `LOGIN_SUCCESS`, creates a session, sets cookies.
Wrong email and wrong password give the **same** message ("Email or password is incorrect").

## 5. Cookies and tokens
| | `qv_access` | `qv_refresh` |
|---|---|---|
| What | JWT (HS256) with `sub`=user id, `sid`=session id, `typ:"access"` | 48 random bytes (opaque) |
| Lifetime | 15 minutes | 14 days |
| Stored server-side | only the **session row** (`RefreshSessions`) | its **SHA-256 hash** (never the token) |
| Flags | `HttpOnly; Secure; SameSite=Strict; Path=/api` | same |

- **HttpOnly** → JavaScript (and therefore XSS) can't read them.
- **SameSite=Strict + custom header + Origin check** → CSRF protection.
- **Every request** checks that the session row is still valid, so logout/password-reset takes effect *immediately* (not after 15 minutes).

## 6. Staying logged in: refresh rotation
When the access token expires the API returns 401. `lib/api.ts` calls `POST /auth/refresh` **once** (all concurrent requests share the same refresh):
```sql
UPDATE "RefreshSessions" SET "RevokedAt"=now()
WHERE "TokenHash"=$1 AND "RevokedAt" IS NULL AND "ExpiresAt">now() RETURNING "UserId"
```
That single statement is the **atomic claim**: a refresh token works exactly once. If an attacker replays a stolen token, it's already used.

## 7. Forgot / reset password
1. `POST /auth/forgot-password` — always answers `{success:true}` (never reveals if the email exists). If the account exists, an email with a **signed 30-minute token** is sent.
2. The link looks like `/reset-password/#token=…&email=…` — the token is in the **fragment** (`#`), which browsers never send to servers, never put in logs or `Referer` headers.
3. The token is a JWT with `typ:"password-reset"` and a **fingerprint of the current password hash**. After one successful reset the fingerprint changes → the same link can't be used twice.
4. Reset updates the hash and **revokes every session**.
The email is in the link only because the browser needs it to derive the new key (the salt depends on the email).

## 8. Account controls (Settings → Account & security)
Change password (needs the current one; signs out *other* devices) · sign out everywhere · activity log (last 40 events) · download all my data · delete account (password + type `DELETE`).

## 9. Optional bot protection
If `TURNSTILE_SECRET` is set (and the site key at build time), register/login/forgot-password require a Cloudflare Turnstile token, verified server-side. It **fails closed**: if verification can't complete, the request is refused.

## 10. Honest limitations (say these in interviews — it shows maturity)
- The server can't enforce a password *policy* (it only sees a key). The browser enforces ≥ 12 characters + breach check; a direct API caller could register with a weak password.
- Old accounts from the previous .NET backend (bcrypt) can't log in until they use *Forgot password*.
- Rate-limit "IP" is Render's shared address when traffic comes through the rewrite, so the **per-email** limit does the real work.

## 11. Code map
`apps/web/lib/kdf.ts` · `components/AuthForm.tsx` · `apps/worker/src/security.ts` · `src/routes/auth.ts` · `src/routes/account.ts` · `src/http.ts` (`requireAuth`, `rateLimit`, `requireHuman`) · tests: `test/api.test.ts` (authentication), `test/account.test.ts`.
