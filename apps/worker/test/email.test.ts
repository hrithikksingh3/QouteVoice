import { describe, expect, it, vi } from "vitest";
import { ResendEmailService } from "../src/email";
import type { Env } from "../src/env";

const env = { RESEND_API_KEY: "re_test_key", RESEND_FROM: "QuoteVoice <q@example.com>", RESEND_REPLY_TO: "me@example.com" } as Env;
const pdf = { name: "quotation-1.pdf", bytes: new TextEncoder().encode("%PDF-test"), contentType: "application/pdf" };

describe("ResendEmailService", () => {
  it("posts the documented payload with auth, idempotency key and base64 attachments", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ id: "msg_123" }), { status: 200 }));
    const id = await new ResendEmailService(env, fetcher as unknown as typeof fetch).send("c@example.com", "Subject <b>", "Hello <script>", [pdf], "key-1");
    expect(id).toBe("msg_123");
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test_key");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe("key-1");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ from: env.RESEND_FROM, to: ["c@example.com"], subject: "Subject <b>", reply_to: "me@example.com" });
    expect(body.html).toContain("&lt;script&gt;"); // message is HTML-escaped
    expect(body.attachments).toEqual([{ filename: "quotation-1.pdf", content: btoa("%PDF-test") }]);
  });

  it("works with the default global fetch binding (regression: 'Illegal invocation' on Workers)", async () => {
    const original = globalThis.fetch;
    // Emulates workerd: fetch only works when invoked without a foreign `this`.
    globalThis.fetch = function (this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation: function called with incorrect `this` reference.");
      return Promise.resolve(new Response(JSON.stringify({ id: "msg_ok" }), { status: 200 }));
    } as typeof fetch;
    try { expect(await new ResendEmailService(env).send("c@example.com", "s", "m", [], "k")).toBe("msg_ok"); }
    finally { globalThis.fetch = original; }
  });

  it("fails clearly, without leaking the provider body, when not configured or rejected", async () => {
    await expect(new ResendEmailService({} as Env).send("a@b.c", "s", "m", [], "k")).rejects.toThrow("not configured");
    const rejected = vi.fn(async () => new Response("secret provider detail", { status: 403 }));
    const error = await new ResendEmailService(env, rejected as unknown as typeof fetch).send("a@b.c", "s", "m", [], "k").catch(e => e);
    expect(error.message).toBe("Provider rejected the message (403)."); // non-JSON bodies are never echoed
    const validation = vi.fn(async () => new Response(JSON.stringify({ message: "Invalid `from` field.", name: "validation_error" }), { status: 422 }));
    const detailed = await new ResendEmailService(env, validation as unknown as typeof fetch).send("a@b.c", "s", "m", [], "k").catch(e => e);
    expect(detailed.message).toBe("Provider rejected the message (422): Invalid `from` field.");
  });
});
