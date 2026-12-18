/**
 * Offline development server: the real Worker app running in Node on an in-process
 * PostgreSQL (PGlite), in-memory file storage and a console "email provider".
 * No Neon, Cloudflare or Resend account needed. Data is lost when it stops.
 *
 *   npm run dev:local --workspace=@quotevoice/worker      (http://localhost:8787)
 */
import { createServer } from "node:http";
import { PGlite } from "@electric-sql/pglite";
import { createApp } from "../src/app";
import { ensureSchema } from "../src/schema";
import type { Db } from "../src/db";
import type { Env } from "../src/env";
import { KvFileStorage } from "../src/storage";

const pg = new PGlite();
const db: Db = {
  query: async (text, params = []) => (await pg.query(text, params)).rows as any[],
  batch: async queries => pg.transaction(async tx => {
    const out: Record<string, unknown>[][] = [];
    for (const q of queries) out.push((await tx.query(q.text, q.params ?? [])).rows as Record<string, unknown>[]);
    return out;
  }),
};
await ensureSchema(db, db);
const store = new Map<string, { value: ArrayBuffer; metadata: unknown }>();
const kv = {
  put: async (key: string, value: Uint8Array | ArrayBuffer, opts?: { metadata?: unknown }) => {
    const view = value instanceof Uint8Array ? value : new Uint8Array(value);
    store.set(key, { value: view.slice().buffer, metadata: opts?.metadata });
  },
  getWithMetadata: async (key: string) => { const e = store.get(key); return { value: e?.value ?? null, metadata: e?.metadata ?? null }; },
  list: async () => ({ keys: [...store].map(([name, e]) => ({ name, metadata: e.metadata })), list_complete: true }),
  delete: async (key: string) => { store.delete(key); },
} as unknown as KVNamespace;

const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
const env: Env = {
  DATABASE_URL: "unused", JWT_KEY: "local-dev-key-".repeat(4), ALLOWED_ORIGINS: webOrigin, WEB_ORIGIN: webOrigin, AUTH_SECURE_COOKIES: "false",
  ...(process.env.ADMIN_EMAILS ? { ADMIN_EMAILS: process.env.ADMIN_EMAILS } : {}),
  ...(process.env.REQUIRE_VERIFIED_EMAIL ? { REQUIRE_VERIFIED_EMAIL: process.env.REQUIRE_VERIFIED_EMAIL } : {}),
  __deps: {
    db, files: new KvFileStorage(kv),
    email: { async send(to, subject, text, attachments) {
      console.log(`\n[email] to=${to} subject="${subject}" attachments=${attachments.map(a => `${a.name} (${a.bytes.length} B)`).join(", ") || "none"}\n${text}\n`);
      return "local-" + crypto.randomUUID();
    } },
  },
};
const app = createApp();

createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
  const hasBody = !["GET", "HEAD"].includes(req.method ?? "GET");
  const response = await app.fetch(new Request(`http://localhost:8787${req.url}`, { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined }), env);
  const out: Record<string, string | string[]> = {};
  response.headers.forEach((v, k) => { if (k !== "set-cookie") out[k] = v; });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) out["set-cookie"] = cookies;
  res.writeHead(response.status, out);
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(8787, () => console.log("QuoteVoice local API (PGlite) on http://localhost:8787  — web origin allowed: " + webOrigin));
