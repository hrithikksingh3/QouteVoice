import type { Env } from "./env";
import { base64 } from "./security";

export interface Attachment { name: string; bytes: Uint8Array; contentType: string }

export interface EmailService {
  /** Returns the provider message id. Throws on any failure. */
  send(to: string, subject: string, text: string, attachments: Attachment[], idempotencyKey: string, html?: string): Promise<string>;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export class ResendEmailService implements EmailService {
  // Wrapped on purpose: Workers' fetch throws "Illegal invocation" when called as a method of another object.
  constructor(private env: Env, private fetcher: typeof fetch = (input, init) => fetch(input, init)) {}

  async send(to: string, subject: string, text: string, attachments: Attachment[], idempotencyKey: string, html?: string): Promise<string> {
    const { RESEND_API_KEY: apiKey, RESEND_FROM: from } = this.env;
    if (!apiKey || !from) throw new Error("Resend is not configured.");
    if (attachments.reduce((n, a) => n + a.bytes.length, 0) > 30_000_000) throw new Error("Attachments too large.");
    const response = await this.fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({
        from, to: [to], subject, text,
        html: html ?? `<div style="font-family:Arial,sans-serif;white-space:pre-wrap">${escapeHtml(text)}</div>`,
        ...(this.env.RESEND_REPLY_TO ? { reply_to: this.env.RESEND_REPLY_TO } : {}),
        attachments: attachments.map(a => ({ filename: a.name, content: base64(a.bytes) })),
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) {
      // Resend's error text ("Invalid `from` field", ...) helps the owner fix configuration. It goes to the
      // server log only: routes return a generic failure and never forward this message.
      const detail = await response.json().then((b: unknown) => { const m = (b as { message?: unknown } | null)?.message; return typeof m === "string" ? m.slice(0, 140) : ""; }).catch(() => "");
      throw new Error(`Provider rejected the message (${response.status})${detail ? `: ${detail}` : "."}`);
    }
    const body = (await response.json()) as { id?: string };
    if (!body.id) throw new Error("Provider returned no message id.");
    return body.id;
  }
}
