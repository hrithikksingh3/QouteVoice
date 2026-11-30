# Testing

`npm test`
- **Worker (vitest, 55 tests)**: pricing engine, safety helpers, PDF writer + image parsing, migration idempotency, and HTTP integration tests that run the real Hono app against in-process PostgreSQL (PGlite): auth (cookies, hashing, lockout, rate limit, rotation, logout, tamper/expiry, reset), CSRF/CORS/headers, SQL-metacharacter input, tenant isolation across every resource, uploads, quotation lifecycle and server pricing, PDF/XLSX content, email idempotency and failure handling, dashboard.
- **Web (node:test, 11 tests)**: forms and the browser key-derivation vector shared with the Worker tests.
- **Not covered**: browser E2E (Playwright), and live Neon / Resend / Cloudflare runtime. Run the manual verification in [deploy.md](deploy.md) after the first deployment and check `wrangler tail` for CPU-limit errors.
