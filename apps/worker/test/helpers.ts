import { PGlite } from "@electric-sql/pglite";
import { createApp } from "../src/app";
import { ensureSchema } from "../src/schema";
import type { Db } from "../src/db";
import type { Env } from "../src/env";
import type { Attachment, EmailService } from "../src/email";
import type { FileStorage } from "../src/storage";
import { KvFileStorage } from "../src/storage";

export const ORIGIN = "https://app.test";

/** Same algorithm as apps/web/lib/kdf.ts (tests use fewer iterations for speed; the server is agnostic). */
export async function deriveAuthKey(email: string, password: string, iterations = 1000): Promise<string> {
  const enc = new TextEncoder();
  const salt = await crypto.subtle.digest("SHA-256", enc.encode("quotevoice:v1:" + email.trim().toLowerCase()));
  const key = await crypto.subtle.importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function pgliteDb(): Promise<Db> {
  const pg = new PGlite();
  const db: Db = {
    query: async (text, params = []) => (await pg.query(text, params)).rows as any[],
    batch: async queries => pg.transaction(async tx => {
      const out: Record<string, unknown>[][] = [];
      for (const q of queries) out.push((await tx.query(q.text, q.params ?? [])).rows as Record<string, unknown>[]);
      return out;
    }),
  };
  await ensureSchema(db, db); // the same migration path the Worker uses in production
  return db;
}

export interface SentEmail { to: string; subject: string; text: string; attachments: Attachment[]; key: string }

export function fakeEmail(options: { fail?: boolean } = {}) {
  const sent: SentEmail[] = [];
  const service: EmailService = {
    async send(to, subject, text, attachments, key) {
      if (options.fail) throw new Error("provider down");
      sent.push({ to, subject, text, attachments, key });
      return "msg_" + sent.length;
    },
  };
  return { sent, service };
}

/** In-memory stand-in for Workers KV. */
export function fakeKv(): KVNamespace {
  const store = new Map<string, { value: ArrayBuffer; metadata: unknown }>();
  return {
    put: async (key: string, value: ArrayBuffer | Uint8Array, opts?: { metadata?: unknown }) => {
      const view = value instanceof Uint8Array ? value : new Uint8Array(value);
      store.set(key, { value: view.slice().buffer, metadata: opts?.metadata });
    },
    getWithMetadata: async (key: string) => { const e = store.get(key); return { value: e?.value ?? null, metadata: e?.metadata ?? null }; },
    list: async () => ({ keys: [...store].map(([name, e]) => ({ name, metadata: e.metadata })), list_complete: true }),
    delete: async (key: string) => { store.delete(key); },
  } as unknown as KVNamespace;
}

export async function setup(options: { failEmail?: boolean; turnstile?: boolean; env?: Partial<Env> } = {}) {
  const db = await pgliteDb();
  const email = fakeEmail({ fail: options.failEmail });
  const files: FileStorage = new KvFileStorage(fakeKv());
  const env: Env = {
    DATABASE_URL: "unused", JWT_KEY: "test-key-".repeat(8), ALLOWED_ORIGINS: ORIGIN, WEB_ORIGIN: ORIGIN,
    __deps: { db, files, email: email.service, ...(options.turnstile ? { verifyHuman: async (token: string) => token === "good-token" } : {}) },
    ...(options.turnstile ? { TURNSTILE_SECRET: "test-secret" } : {}),
    ...options.env,
  };
  const app = createApp();

  class Session {
    cookies = new Map<string, string>();
    async call(method: string, path: string, json?: unknown, extra: { headers?: Record<string, string>; form?: FormData; origin?: string | null; rawPassword?: boolean } = {}) {
      const headers: Record<string, string> = { "x-quotevoice-request": "1", ...extra.headers };
      if (extra.origin !== null) headers.origin = extra.origin ?? ORIGIN;
      if (this.cookies.size) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
      let body: BodyInit | undefined;
      if (extra.form) body = extra.form;
      else if (json !== undefined) {
        const o = json as Record<string, unknown>;
        // Behave like the browser: send the derived key, never the raw password.
        if (!extra.rawPassword && o && typeof o.password === "string" && typeof o.email === "string") json = { ...o, password: await deriveAuthKey(o.email, o.password) };
        body = JSON.stringify(json); headers["content-type"] = "application/json"; }
      const response = await app.fetch(new Request("https://api.test" + path, { method, headers, body }), env);
      for (const line of response.headers.getSetCookie()) {
        const [pair, ...attrs] = line.split(";");
        const [name, value] = [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)];
        if (!value || attrs.some(a => /max-age=0/i.test(a)) || /expires=Thu, 01 Jan 1970/i.test(line)) this.cookies.delete(name); else this.cookies.set(name, value);
      }
      return response;
    }
    async json(method: string, path: string, body?: unknown, extra?: Parameters<Session["call"]>[3]) {
      const response = await this.call(method, path, body, extra);
      return { status: response.status, body: (response.status === 204 ? null : await response.json().catch(() => null)) as any, response };
    }
  }

  let counter = 0;
  async function register(name = "Asha", options: { verified?: boolean; email?: string } = {}) {
    const s = new Session();
    const email = options.email ?? `user${++counter}-${Math.random().toString(36).slice(2, 7)}@example.com`;
    const r = await s.call("POST", "/api/v1/auth/register", { email, password: "correct horse battery", displayName: name });
    if (r.status !== 201) throw new Error("register failed " + r.status);
    if (options.verified !== false) await db.query(`UPDATE "Users" SET "EmailVerified"=true WHERE "Email"=$1`, [email]);
    return { s, email };
  }
  return { env, app, db, email, files, Session, register };
}

export const PNG_1X1 = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), c => c.charCodeAt(0));

export const quotationBody = (clientId: string, extra: Record<string, unknown> = {}) => ({
  clientId, campaignName: "Summer Campaign", issueDate: "2026-06-01", expiryDate: "2026-07-01", currency: "INR",
  discountAmount: 5000, taxRate: 18, adjustmentAmount: 0, paymentTerms: "50% advance", terms: "Standard terms apply.", notes: null,
  items: [
    { platform: "Instagram", name: "Reel", quantity: 2, unitRate: 15000, description: "30s reel" },
    { platform: "Instagram", name: "Story", quantity: 3, unitRate: 4000 },
    { platform: "YouTube", name: "Short", quantity: 1, unitRate: 8000 },
  ],
  packages: [],
  ...extra,
});
