# Email system

## 1. What emails does the app send?
| Email | Trigger | Contains |
|---|---|---|
| **Quotation** | "Send quotation" button | your message + PDF (+ Excel) attachment |
| **Password reset** | Forgot password | 30-minute signed link |
| **Email verification** | "Send verification email" | 30-minute signed link |

## 2. Design: a port and an adapter
```mermaid
flowchart LR
  R["route handler"] -->|"emailService.send(to, subject, text, attachments, idempotencyKey)"| P(["EmailService interface"])
  P --> A["ResendEmailService (production)"]
  P --> F["fake in tests / console in dev:local"]
  A --> API["api.resend.com/emails"]
```
Business code depends on the **interface**, not on Resend. Switching provider = write one new class.

## 3. Sending a quotation, step by step (the careful part)
1. Validate body (recipient, subject ≤150, message ≤4000, `idempotencyKey`).
2. Only Draft/Generated/Sent quotations can be sent.
3. Compute `key = SHA-256(userId:quotationId:idempotencyKey)`; if a delivery with that key exists → return its stored result (`replayed:true`). **No second email.**
4. Render the PDF (and Excel if ticked).
5. **Insert the `EmailDeliveries` row first** (unique key) — this "claims" the send. A race loses on the unique constraint.
6. Call Resend with the same key as `Idempotency-Key`.
7. Success → store provider message id, quotation → **Sent**, audit `QUOTATION_SENT`. Failure → store a **generic** reason, audit `QUOTATION_EMAIL_FAILED`, quotation unchanged.
8. Return `{deliveryId, status}`.

## 4. Why idempotency matters
Networks fail and users double-click. Without it a retry could email the client twice. With it, repeating the same attempt is harmless.

## 5. Message safety
Subject/message are user text. The HTML part is **HTML-escaped**; a plain-text part is always included. Attachments are capped at 30 MB total. File names are generated (`quotation-<safe number>.pdf`).

## 6. Templates
Settings → *Email templates* stores a subject and message with placeholders `{number} {client} {campaign} {total} {validUntil} {business}`. The quotation page fills them in (`lib/template.ts`) as **editable defaults**.

## 7. Configuration & free-tier facts
Secrets: `RESEND_API_KEY`, `RESEND_FROM` (verified sender domain), optional `RESEND_REPLY_TO`. Free plan ≈ 100 emails/day. Without a verified domain Resend only delivers to the account owner; recipients on test domains such as `example.com` are rejected (HTTP 422).

## 8. Error handling & logging
The adapter throws errors with **our** messages only (`Provider rejected the message (422): …` using Resend's *validation text*, never headers/keys). The route logs it for the owner (`wrangler tail`) and returns only `status:"failed"`. Provider bodies are never forwarded.

## 9. A real bug worth telling
Emails silently failed in production because the adapter stored `fetch` as an object property and called `this.fetcher(...)`. Cloudflare's runtime throws **"Illegal invocation"** when `fetch` is called as a method of another object. Tests missed it because they used a *fake* sender. Fix: wrap (`(i, init) => fetch(i, init)`) and add a regression test that emulates the Workers rule. **Lesson:** also test the real adapter, not only the fake.

## 10. Limits / next steps
No automatic retry queue, bounce webhooks, or open tracking. A natural next step is a Cloudflare Queue + Resend webhooks.
