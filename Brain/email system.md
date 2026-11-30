# Email system

`IEmailService` is implemented by `ResendEmailService`. It calls Resend's `POST /emails` API using `Resend__ApiKey`, a verified `Resend__From` sender, and an optional `Resend__ReplyTo`. The service sends a plain-text and HTML-safe message plus Base64 PDF/XLSX attachments. It applies the application delivery key as Resend's `Idempotency-Key`, preventing duplicate sends across retries. PDF is always attached; XLSX is opt-in. Provider message IDs and safe failure reasons are recorded; API keys and provider response bodies are never logged.

