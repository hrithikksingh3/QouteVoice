# Email system

`EmailService` (`src/email.ts`) has one implementation, `ResendEmailService`, calling Resend `POST /emails` with `RESEND_API_KEY`, a verified `RESEND_FROM` sender and optional `RESEND_REPLY_TO`. Messages carry a plain-text body, an HTML-escaped copy, and base64 PDF (always) and XLSX (optional) attachments (30 MB cap).

- **Idempotency**: the client sends an `idempotencyKey`; the API hashes `userId:quotationId:key`, inserts an `EmailDeliveries` row (unique key) *before* calling the provider, and passes the hash as Resend's `Idempotency-Key`. A retry returns the stored outcome (`replayed: true`) without a second email.
- **Outcome**: `sent` (provider message id stored, quotation → Sent) or `failed` (generic reason stored, quotation unchanged). Provider bodies are never logged or returned.
- **Account emails** (reset, verification): same provider; links are signed, 30 minutes, in the URL fragment.
- **Not implemented**: automatic retries (the user retries with a new attempt), open tracking, bounce webhooks.
- **Free tier**: Resend allows 100 emails/day; the sender domain must be verified.
