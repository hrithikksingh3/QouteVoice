import { beforeAll, describe, expect, it } from "vitest";
import { PNG_1X1, deriveAuthKey, quotationBody, setup } from "./helpers";
import { unzipSync, strFromU8 } from "fflate";
import { USER_LIMIT_PER_MINUTE } from "../src/http";
import { PDFDocument } from "pdf-lib";

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { t = await setup(); });

async function seeded(name = "Asha") {
  const { s, email } = await t.register(name);
  const client = (await s.json("POST", "/api/v1/clients", { name: "Priya", company: "Acme Brands", email: "priya@acme.test" })).body;
  return { s, email, client };
}

describe("client-side key derivation", () => {
  it("matches the fixed test vector shared with the web app", async () => {
    // apps/web tests assert this exact value for the same inputs (1,000 iterations).
    expect(await deriveAuthKey(" Asha@Example.com ", "correct horse battery", 1000)).toBe("pGEN8wppeXsuQ48leAOU9LTTu4jdqpnVN5QTRHwDVGU");
  });
});

describe("health", () => {
  it("serves liveness and readiness", async () => {
    const { s } = await seeded();
    expect((await s.json("GET", "/health/live")).body).toEqual({ status: "ok" });
    expect((await s.json("GET", "/health/ready")).body).toEqual({ status: "ok" });
  });
});

describe("authentication", () => {
  it("registers, signs in, and exposes the account", async () => {
    const { s, email } = await t.register("Asha", { verified: false });
    const me = (await s.json("GET", "/api/v1/auth/me")).body;
    expect(me).toMatchObject({ email, displayName: "Asha", emailVerified: false });
    const profile = (await s.json("GET", "/api/v1/profile")).body;
    expect(profile).toMatchObject({ name: "Asha", currency: "INR", quotationPrefix: "QV-Q" });
  });

  it("sets HttpOnly, Secure, SameSite=Strict cookies and stores only hashes", async () => {
    const s = new t.Session();
    const r = await s.call("POST", "/api/v1/auth/register", { email: "cookie@example.com", password: "correct horse battery", displayName: "C" });
    const cookies = r.headers.getSetCookie().join("\n");
    expect(cookies).toMatch(/qv_access=.*HttpOnly/i);
    expect(cookies).toMatch(/Secure/i);
    expect(cookies).toMatch(/SameSite=Strict/i);
    const refresh = s.cookies.get("qv_refresh")!;
    const rows = await t.db.query(`SELECT "TokenHash" FROM "RefreshSessions"`);
    expect(JSON.stringify(rows)).not.toContain(refresh);
    const [user] = await t.db.query<{ PasswordHash: string }>(`SELECT "PasswordHash" FROM "Users" WHERE "Email"='cookie@example.com'`);
    expect(user.PasswordHash).toMatch(/^v2\$[A-Za-z0-9_-]{22}\$[0-9a-f]{64}$/);
    expect(user.PasswordHash).not.toContain("correct horse");
  });

  it("rejects duplicates, weak passwords, and bad logins with generic errors", async () => {
    const { email } = await t.register();
    const s = new t.Session();
    const dup = await s.json("POST", "/api/v1/auth/register", { email, password: "correct horse battery", displayName: "Dup" });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("EMAIL_IN_USE");
    // The API only accepts the browser-derived key: a raw password is rejected outright.
    expect((await s.json("POST", "/api/v1/auth/register", { email: "new@example.com", password: "correct horse battery", displayName: "X" }, { rawPassword: true })).status).toBe(400);
    expect((await s.json("POST", "/api/v1/auth/login", { email, password: "correct horse battery" }, { rawPassword: true })).status).toBe(400);
    const wrong = await s.json("POST", "/api/v1/auth/login", { email, password: "wrong password!!" });
    const unknown = await s.json("POST", "/api/v1/auth/login", { email: "nobody@example.com", password: "wrong password!!" });
    expect(wrong.status).toBe(401);
    expect(wrong.body).toMatchObject({ success: false, error: { code: "UNAUTHORIZED" } });
    expect(unknown.body.error).toEqual(wrong.body.error);
    expect((await s.json("POST", "/api/v1/auth/login", { email, password: "correct horse battery" })).status).toBe(200);
  });

  it("locks an account after repeated failures", async () => {
    const { email } = await t.register();
    await t.db.query(`DELETE FROM "RateLimits"`);
    const s = new t.Session();
    for (let i = 0; i < 8; i++) {
      await t.db.query(`DELETE FROM "RateLimits"`);
      expect((await s.json("POST", "/api/v1/auth/login", { email, password: "wrong password!!" })).status).toBe(401);
    }
    await t.db.query(`DELETE FROM "RateLimits"`);
    expect((await s.json("POST", "/api/v1/auth/login", { email, password: "correct horse battery" })).status).toBe(401);
  });

  it("rate limits login attempts per account", async () => {
    const { email } = await t.register();
    await t.db.query(`DELETE FROM "RateLimits"`);
    const s = new t.Session();
    const codes: number[] = [];
    for (let i = 0; i < 30; i++) codes.push((await s.json("POST", "/api/v1/auth/login", { email, password: "wrong password!!" })).status);
    expect(codes).toContain(429);
  });

  it("requires a session for protected routes", async () => {
    const s = new t.Session();
    for (const path of ["/api/v1/auth/me", "/api/v1/profile", "/api/v1/clients", "/api/v1/quotations", "/api/v1/dashboard", "/api/v1/packages"])
      expect((await s.json("GET", path)).status).toBe(401);
  });

  it("rotates refresh tokens once and revokes sessions on logout", async () => {
    const { s } = await t.register();
    const oldRefresh = s.cookies.get("qv_refresh")!;
    expect((await s.json("POST", "/api/v1/auth/refresh")).status).toBe(200);
    expect(s.cookies.get("qv_refresh")).not.toBe(oldRefresh);
    const replay = new t.Session(); replay.cookies.set("qv_refresh", oldRefresh);
    expect((await replay.json("POST", "/api/v1/auth/refresh")).status).toBe(401);
    const access = s.cookies.get("qv_access")!;
    expect((await s.json("POST", "/api/v1/auth/logout")).status).toBe(204);
    const stolen = new t.Session(); stolen.cookies.set("qv_access", access);
    expect((await stolen.json("GET", "/api/v1/auth/me")).status).toBe(401);
  });

  it("rejects tampered and expired tokens", async () => {
    const { s } = await t.register();
    const [h, p, sig] = s.cookies.get("qv_access")!.split(".");
    const forged = new t.Session(); forged.cookies.set("qv_access", `${h}.${p}.${sig.slice(0, -2)}AA`);
    expect((await forged.json("GET", "/api/v1/auth/me")).status).toBe(401);
    const none = new t.Session(); none.cookies.set("qv_access", `${btoa('{"alg":"none"}')}.${p}.`);
    expect((await none.json("GET", "/api/v1/auth/me")).status).toBe(401);
    await t.db.query(`UPDATE "RefreshSessions" SET "ExpiresAt"=now()-interval '1 minute'`);
    expect((await s.json("GET", "/api/v1/auth/me")).status).toBe(401);
  });

  it("resets a password via an emailed single-use link and signs out other sessions", async () => {
    const { s, email } = await t.register();
    const mark = t.email.sent.length;
    await t.db.query(`DELETE FROM "RateLimits"`);
    const anon = new t.Session();
    expect((await anon.json("POST", "/api/v1/auth/forgot-password", { email })).body).toEqual({ success: true });
    expect((await anon.json("POST", "/api/v1/auth/forgot-password", { email: "ghost@example.com" })).body).toEqual({ success: true });
    expect(t.email.sent.length).toBe(mark + 1);
    const token = decodeURIComponent(/#token=([^&\s]+)/.exec(t.email.sent[mark].text)![1]);
    expect(decodeURIComponent(/&email=(\S+)/.exec(t.email.sent[mark].text)![1])).toBe(email); // the page needs it to derive the key
    expect((await anon.json("POST", "/api/v1/auth/reset-password", { token: "garbage", email, password: "another long password" })).status).toBe(400);
    expect((await anon.json("POST", "/api/v1/auth/reset-password", { token, email, password: "another long password" })).status).toBe(200);
    expect((await anon.json("POST", "/api/v1/auth/reset-password", { token, email, password: "yet another password" })).status).toBe(400);
    expect((await s.json("GET", "/api/v1/auth/me")).status).toBe(401);
    expect((await anon.json("POST", "/api/v1/auth/login", { email, password: "another long password" })).status).toBe(200);
  });

  it("does not accept a reset token as an access token or vice versa", async () => {
    const { s, email } = await t.register();
    await t.db.query(`DELETE FROM "RateLimits"`);
    const mark = t.email.sent.length;
    await s.json("POST", "/api/v1/auth/forgot-password", { email });
    const token = decodeURIComponent(/#token=([^&\s]+)/.exec(t.email.sent[mark].text)![1]);
    const bad = new t.Session(); bad.cookies.set("qv_access", token);
    expect((await bad.json("GET", "/api/v1/auth/me")).status).toBe(401);
    expect((await s.json("POST", "/api/v1/auth/verify-email", { token })).status).toBe(400);
  });
});

describe("request hardening", () => {
  it("blocks cross-origin and header-less writes (CSRF)", async () => {
    const { s } = await t.register();
    expect((await s.json("POST", "/api/v1/clients", { name: "X" }, { origin: "https://evil.test" })).status).toBe(403);
    expect((await s.json("POST", "/api/v1/clients", { name: "X" }, { headers: { "x-quotevoice-request": "" } })).status).toBe(403);
    expect((await s.json("POST", "/api/v1/clients", { name: "X" })).status).toBe(201);
  });

  it("answers CORS preflight only for allowed origins", async () => {
    const ok = await t.app.fetch(new Request("https://api.test/api/v1/clients", { method: "OPTIONS", headers: { origin: "https://app.test", "access-control-request-method": "POST" } }), t.env);
    expect(ok.headers.get("access-control-allow-origin")).toBe("https://app.test");
    expect(ok.headers.get("access-control-allow-credentials")).toBe("true");
    const bad = await t.app.fetch(new Request("https://api.test/api/v1/clients", { method: "OPTIONS", headers: { origin: "https://evil.test", "access-control-request-method": "POST" } }), t.env);
    expect(bad.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("sends security headers and never leaks internals in errors", async () => {
    const { s } = await t.register();
    const r = await s.json("GET", "/api/v1/clients/not-a-guid");
    expect(r.status).toBe(404);
    expect(r.response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.response.headers.get("x-frame-options")).toBe("DENY");
    expect(r.body).toMatchObject({ success: false, error: { code: "NOT_FOUND" } });
    expect(typeof r.body.requestId).toBe("string");
    const broken = await s.json("POST", "/api/v1/clients", { name: "" });
    expect(broken.body.error.code).toBe("VALIDATION_ERROR");
    expect(JSON.stringify(broken.body)).not.toMatch(/zod|stack|SELECT|at /i);
  });

  it("refuses oversized bodies", async () => {
    const { s } = await t.register();
    const r = await s.call("POST", "/api/v1/clients", { name: "x" }, { headers: { "content-length": String(3 * 1024 * 1024) } });
    expect(r.status).toBe(413);
  });

  it("treats SQL metacharacters in input and search as data", async () => {
    const { s } = await seeded();
    const evil = "Robert'); DROP TABLE \"Clients\";--";
    expect((await s.json("POST", "/api/v1/clients", { name: evil })).status).toBe(201);
    const found = (await s.json("GET", "/api/v1/clients?query=" + encodeURIComponent("%"))).body;
    expect(found.total).toBe(0);
    expect((await s.json("GET", "/api/v1/clients?query=Robert")).body.total).toBe(1);
  });
});

describe("tenant isolation (IDOR)", () => {
  it("never exposes or mutates another user's resources", async () => {
    const a = await seeded("Alice");
    const q = (await a.s.json("POST", "/api/v1/quotations", quotationBody(a.client.id))).body;
    const deliverable = (await a.s.json("POST", "/api/v1/deliverables", { platform: "Instagram", name: "Reel", defaultRate: 100, currency: "INR" })).body;
    const pack = (await a.s.json("POST", "/api/v1/packages", { name: "P", items: [{ deliverableId: deliverable.id, quantity: 1 }] })).body;
    const b = await seeded("Bob");

    const attempts: [string, string, unknown?][] = [
      ["GET", `/api/v1/clients/${a.client.id}`], ["PUT", `/api/v1/clients/${a.client.id}`, { name: "hacked" }], ["DELETE", `/api/v1/clients/${a.client.id}`],
      ["GET", `/api/v1/quotations/${q.id}`], ["PUT", `/api/v1/quotations/${q.id}`, quotationBody(b.client.id)], ["DELETE", `/api/v1/quotations/${q.id}`],
      ["GET", `/api/v1/quotations/${q.id}/history`], ["POST", `/api/v1/quotations/${q.id}/generate/pdf`], ["POST", `/api/v1/quotations/${q.id}/duplicate`],
      ["POST", `/api/v1/quotations/${q.id}/status`, { status: "Cancelled" }],
      ["POST", `/api/v1/quotations/${q.id}/send`, { recipient: "x@example.com", subject: "s", message: "m", idempotencyKey: "k" }],
      ["PUT", `/api/v1/deliverables/${deliverable.id}`, { platform: "X", name: "x", defaultRate: 1, currency: "INR" }], ["DELETE", `/api/v1/deliverables/${deliverable.id}`],
      ["GET", `/api/v1/packages/${pack.id}`], ["DELETE", `/api/v1/packages/${pack.id}`],
      ["PUT", `/api/v1/packages/${pack.id}`, { name: "P", items: [{ deliverableId: deliverable.id, quantity: 1 }] }],
    ];
    for (const [method, path, body] of attempts) expect((await b.s.json(method, path, body)).status, `${method} ${path}`).toBe(404);

    // B cannot attach A's client to B's quotation, nor use A's deliverable in a package.
    expect((await b.s.json("POST", "/api/v1/quotations", quotationBody(a.client.id))).status).toBe(404);
    expect((await b.s.json("POST", "/api/v1/packages", { name: "Steal", items: [{ deliverableId: deliverable.id, quantity: 1 }] })).status).toBe(404);
    expect((await b.s.json("GET", "/api/v1/deliverables")).body).toEqual([]);
    expect((await b.s.json("GET", "/api/v1/quotations")).body.total).toBe(0);
    expect((await b.s.json("GET", `/api/v1/quotations?clientId=${a.client.id}`)).body.total).toBe(0);
    // Alice's data is untouched.
    expect((await a.s.json("GET", `/api/v1/clients/${a.client.id}`)).body.name).toBe("Priya");
    expect((await a.s.json("GET", `/api/v1/quotations/${q.id}`)).status).toBe(200);
  });
});

describe("catalog", () => {
  it("manages profile, clients, deliverables, packages and platforms", async () => {
    const { s } = await seeded();
    const profile = (await s.json("PUT", "/api/v1/profile", {
      name: "Asha Rao", businessName: "Asha Studio", phone: "+91 98765 43210", website: "https://asha.example", address: "Pune", taxIdentifier: "GST123",
      currency: "inr", timezone: "Asia/Kolkata", quotationPrefix: "as-q", defaultTerms: "T", defaultPaymentTerms: "P", brandColor: "#112233",
    })).body;
    expect(profile).toMatchObject({ businessName: "Asha Studio", currency: "INR", quotationPrefix: "AS-Q", brandColor: "#112233" });
    expect((await s.json("PUT", "/api/v1/profile", { ...profile, brandColor: "red" })).status).toBe(400);
    expect((await s.json("PUT", "/api/v1/profile", { ...profile, website: "javascript:alert(1)" })).status).toBe(400);

    const d1 = (await s.json("POST", "/api/v1/deliverables", { platform: "Instagram", name: "Reel", defaultRate: 15000, currency: "inr", durationMinutes: 1 })).body;
    const d2 = (await s.json("POST", "/api/v1/deliverables", { platform: "Instagram", name: "Story", defaultRate: 4000, currency: "INR" })).body;
    expect(d1).toMatchObject({ currency: "INR", defaultRate: 15000, active: true, durationMinutes: 1 });
    expect((await s.json("POST", "/api/v1/deliverables", { platform: "Instagram", name: "Neg", defaultRate: -1, currency: "INR" })).status).toBe(400);
    expect((await s.json("GET", "/api/v1/deliverables?platform=Instagram")).body).toHaveLength(2);
    expect((await s.json("PUT", `/api/v1/deliverables/${d2.id}`, { platform: "Instagram", name: "Story", defaultRate: 5000, currency: "INR" })).body.defaultRate).toBe(5000);

    const pack = (await s.json("POST", "/api/v1/packages", { name: "Starter", discountAmount: 2000, items: [{ deliverableId: d1.id, quantity: 2 }, { deliverableId: d2.id, quantity: 3 }] })).body;
    expect(pack).toMatchObject({ name: "Starter", individualValue: 45000, finalPrice: 43000, currency: "INR" });
    expect(pack.items.map((i: any) => i.name)).toEqual(["Reel", "Story"]);
    expect((await s.json("POST", "/api/v1/packages", { name: "Dup", items: [{ deliverableId: d1.id, quantity: 1 }, { deliverableId: d1.id, quantity: 1 }] })).status).toBe(400);
    expect((await s.json("POST", "/api/v1/packages", { name: "TooBig", discountAmount: 1e6, items: [{ deliverableId: d1.id, quantity: 1 }] })).status).toBe(400);
    const edited = (await s.json("PUT", `/api/v1/packages/${pack.id}`, { name: "Starter 2", customPrice: 40000, items: [{ deliverableId: d1.id, quantity: 1 }] })).body;
    expect(edited).toMatchObject({ name: "Starter 2", finalPrice: 40000, individualValue: 15000 });
    expect((await s.json("DELETE", `/api/v1/packages/${pack.id}`)).status).toBe(204);
    expect((await s.json("GET", "/api/v1/packages")).body).toEqual([]);

    const platforms = (await s.json("GET", "/api/v1/social-platforms")).body;
    expect(platforms.slice(0, 3).map((p: any) => p.name)).toEqual(["Instagram", "YouTube", "Facebook"]);
    expect((await s.json("POST", "/api/v1/social-platforms", { name: "instagram" })).status).toBe(409);
    const custom = (await s.json("POST", "/api/v1/social-platforms", { name: "Threads" })).body;
    await s.json("POST", "/api/v1/deliverables", { platform: "Threads", name: "Post", defaultRate: 10, currency: "INR" });
    expect((await s.json("PUT", `/api/v1/social-platforms/${custom.id}`, { name: "Bluesky", active: true, displayOrder: 1 })).body.name).toBe("Bluesky");
    expect((await s.json("GET", "/api/v1/deliverables?platform=Bluesky")).body).toHaveLength(1);

    const sp = (await s.json("POST", "/api/v1/social-profiles", { platform: "Instagram", handle: "@asha" })).body;
    expect((await s.json("POST", "/api/v1/social-profiles", { platform: "Instagram", handle: "@asha2" })).body.id).toBe(sp.id);
    expect((await s.json("GET", "/api/v1/social-profiles")).body).toHaveLength(1);
    expect((await s.json("DELETE", `/api/v1/social-profiles/${sp.id}`)).status).toBe(204);
  });

  it("paginates clients, deletes permanently, and audits it", async () => {
    const { s } = await t.register();
    for (let i = 0; i < 25; i++) await s.json("POST", "/api/v1/clients", { name: `Client ${String(i).padStart(2, "0")}` });
    const page2 = (await s.json("GET", "/api/v1/clients?page=2&pageSize=10")).body;
    expect(page2).toMatchObject({ total: 25, page: 2, pageSize: 10 });
    expect(page2.items).toHaveLength(10);
    expect((await s.json("GET", "/api/v1/clients?pageSize=9999")).body.pageSize).toBe(100);
    const id = page2.items[0].id;
    expect((await s.json("DELETE", `/api/v1/clients/${id}`)).status).toBe(204);
    expect((await s.json("GET", `/api/v1/clients/${id}`)).status).toBe(404);
    expect(await t.db.query(`SELECT 1 FROM "Clients" WHERE "Id"=$1`, [id])).toEqual([]); // really gone from the database
    const types = (await t.db.query<{ Type: string }>(`SELECT "Type" FROM "AuditEvents" WHERE "EntityId"=$1`, [id])).map(r => r.Type);
    expect(types).toEqual(expect.arrayContaining(["CLIENT_DELETED"]));
  });
});

describe("logo uploads", () => {
  const upload = (s: InstanceType<typeof t.Session>, path: string, bytes: Uint8Array, type: string, name = "logo.png") => {
    const form = new FormData(); form.append("file", new File([bytes as BlobPart], name, { type }));
    return s.json("POST", path, undefined, { form });
  };

  it("accepts a real PNG, serves it publicly, and ignores client file names", async () => {
    const { s, client } = await seeded();
    const r = await upload(s, "/api/v1/profile/logo", PNG_1X1, "image/png", "../../evil.php");
    expect(r.status).toBe(200);
    expect(r.body.logoUrl).toMatch(/^\/api\/v1\/files\/[0-9a-f]{32}$/);
    expect(r.body.logoUrl).not.toContain("evil");
    const file = await new t.Session().call("GET", r.body.logoUrl);
    expect(file.status).toBe(200);
    expect(file.headers.get("content-type")).toBe("image/png");
    expect(file.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(PNG_1X1);
    expect((await upload(s, `/api/v1/clients/${client.id}/logo`, PNG_1X1, "image/png")).body.logoUrl).toMatch(/files/);
  });

  it("rejects fake, executable, SVG, empty and oversized files", async () => {
    const { s } = await seeded();
    expect((await upload(s, "/api/v1/profile/logo", new TextEncoder().encode("<?php system($_GET[0]); ?>"), "image/png")).status).toBe(400);
    expect((await upload(s, "/api/v1/profile/logo", new TextEncoder().encode("<svg onload=alert(1)/>"), "image/svg+xml", "x.svg")).status).toBe(400);
    expect((await upload(s, "/api/v1/profile/logo", PNG_1X1, "application/x-msdownload", "x.exe")).status).toBe(400);
    expect((await upload(s, "/api/v1/profile/logo", new Uint8Array(0), "image/png")).status).toBe(400);
    const big = new Uint8Array(1024 * 1024 + 10); big.set(PNG_1X1);
    expect((await upload(s, "/api/v1/profile/logo", big, "image/png")).status).toBe(413);
    expect((await new t.Session().json("POST", "/api/v1/profile/logo")).status).toBe(401);
  });

  it("does not serve unknown or malformed file ids", async () => {
    const s = new t.Session();
    expect((await s.call("GET", "/api/v1/files/" + "0".repeat(32))).status).toBe(404);
    expect([401, 404]).toContain((await s.call("GET", "/api/v1/files/..%2F..%2Fsecret")).status); // not on the public list => denied
  });
});

describe("quotations", () => {
  it("creates, prices on the server, edits drafts and tracks status", async () => {
    const { s, client } = await seeded();
    const calc = (await s.json("POST", "/api/v1/quotations/calculate", { items: [{ quantity: 2, unitRate: 15000 }], packages: [], discountAmount: 0, taxRate: 18, adjustmentAmount: 0 })).body;
    expect(calc).toMatchObject({ subtotal: 30000, tax: 5400, total: 35400 });
    expect((await s.json("POST", "/api/v1/quotations/calculate", { items: [], packages: [], discountAmount: 0, taxRate: 0, adjustmentAmount: 0 })).status).toBe(400);

    const created = (await s.json("POST", "/api/v1/quotations", quotationBody(client.id))).body;
    expect(created.number).toMatch(/^QV-Q-\d{4}-[0-9A-F]{10}$/);
    expect(created.totals).toMatchObject({ subtotal: 50000, discount: 5000, tax: 8100, total: 53100 });

    const got = (await s.json("GET", `/api/v1/quotations/${created.id}`)).body;
    expect(got.quotation).toMatchObject({ status: "Draft", campaignName: "Summer Campaign", issueDate: "2026-06-01", currency: "INR", client: { company: "Acme Brands" } });
    expect(got.quotation.items.map((i: any) => i.name)).toEqual(["Reel", "Story", "Short"]);
    expect(got.totals.total).toBe(53100);

    // Client-supplied totals are ignored: there is simply no field to trust.
    const edited = (await s.json("PUT", `/api/v1/quotations/${created.id}`, { ...quotationBody(client.id), items: [{ platform: "Instagram", name: "Reel", quantity: 1, unitRate: 1000 }], discountAmount: 0, taxRate: 0, total: 1, totals: { total: 1 } })).body;
    expect(edited.totals.total).toBe(1000);
    expect(edited.quotation.items).toHaveLength(1);

    expect((await s.json("POST", "/api/v1/quotations", quotationBody(client.id, { discountAmount: 9e9 }))).status).toBe(400);
    expect((await s.json("POST", "/api/v1/quotations", quotationBody(client.id, { expiryDate: "2026-05-01" }))).status).toBe(400);
    expect((await s.json("POST", "/api/v1/quotations", quotationBody(client.id, { issueDate: "2026-02-31x" }))).status).toBe(400);
    expect((await s.json("POST", "/api/v1/quotations", quotationBody(client.id, { items: [{ platform: "I", name: "R", quantity: -1, unitRate: 5 }] }))).status).toBe(400);

    const list = (await s.json("GET", "/api/v1/quotations?status=draft")).body;
    expect(list.total).toBe(1);
    expect(list.items[0]).toMatchObject({ number: created.number, status: "Draft", client: "Priya" });
    expect((await s.json("GET", "/api/v1/quotations?status=bogus")).status).toBe(400);
    expect((await s.json("GET", `/api/v1/quotations?query=${created.number.slice(-6)}`)).body.total).toBe(1);

    expect((await s.json("POST", `/api/v1/quotations/${created.id}/status`, { status: "Accepted" })).status).toBe(409);
    expect((await s.json("POST", `/api/v1/quotations/${created.id}/status`, { status: "Nonsense" })).status).toBe(400);
    const history = (await s.json("GET", `/api/v1/quotations/${created.id}/history`)).body.map((e: any) => e.type);
    expect(history).toEqual(expect.arrayContaining(["QUOTATION_CREATED", "QUOTATION_UPDATED"]));
  });

  it("duplicates quotations and permanently deletes any of them, with their lines and e-mail records", async () => {
    const { s, client } = await seeded();
    const q = (await s.json("POST", "/api/v1/quotations", quotationBody(client.id))).body;
    const copy = (await s.json("POST", `/api/v1/quotations/${q.id}/duplicate`)).body;
    expect(copy.number).not.toBe(q.number);
    const copyFull = (await s.json("GET", `/api/v1/quotations/${copy.id}`)).body;
    expect(copyFull.totals.total).toBe(53100);
    expect((await s.json("DELETE", `/api/v1/quotations/${copy.id}`)).status).toBe(204);
    expect((await s.json("GET", `/api/v1/quotations/${copy.id}`)).status).toBe(404);
    expect(await t.db.query(`SELECT 1 FROM "Quotations" WHERE "Id"=$1`, [copy.id])).toEqual([]);
    expect(await t.db.query(`SELECT 1 FROM "QuotationItem" WHERE "QuotationId"=$1`, [copy.id])).toEqual([]); // lines cascade
    expect((await s.json("DELETE", `/api/v1/quotations/${copy.id}`)).status).toBe(404); // already gone
    // a SENT quotation can be deleted too (the UI asks for confirmation); its delivery record goes with it
    await s.json("POST", `/api/v1/quotations/${q.id}/send`, { recipient: "x@client.test", subject: "s", message: "m", includeExcel: false, idempotencyKey: "del-1" });
    expect((await t.db.query(`SELECT 1 FROM "EmailDeliveries" WHERE "QuotationId"=$1`, [q.id])).length).toBe(1);
    expect((await s.json("DELETE", `/api/v1/quotations/${q.id}`)).status).toBe(204);
    expect(await t.db.query(`SELECT 1 FROM "EmailDeliveries" WHERE "QuotationId"=$1`, [q.id])).toEqual([]);
  });

  it("only edits drafts", async () => {
    const { s, client } = await seeded();
    const q = (await s.json("POST", "/api/v1/quotations", quotationBody(client.id))).body;
    await s.json("POST", `/api/v1/quotations/${q.id}/generate/pdf`);
    expect((await s.json("POST", `/api/v1/quotations/${q.id}/status`, { status: "Cancelled" })).status).toBe(200);
    expect((await s.json("PUT", `/api/v1/quotations/${q.id}`, quotationBody(client.id))).status).toBe(409); // not a draft any more
  });

  it("feeds the dashboard from server-side totals", async () => {
    const { s, client } = await seeded();
    await s.json("POST", "/api/v1/quotations", quotationBody(client.id));
    await s.json("POST", "/api/v1/quotations", quotationBody(client.id, { discountAmount: 0, taxRate: 0 }));
    const d = (await s.json("GET", "/api/v1/dashboard")).body;
    expect(d.metrics).toMatchObject({ totalQuotations: 2, drafts: 2, sent: 0, accepted: 0, quotedValue: 53100 + 50000 });
    expect(d.recentQuotations).toHaveLength(2);
    expect(d.recentClients[0]).toMatchObject({ name: "Priya" });
  });
});

describe("documents", () => {
  async function quoteWithEverything() {
    const { s, client } = await seeded();
    await s.json("POST", "/api/v1/profile/logo", undefined, { form: (() => { const f = new FormData(); f.append("file", new File([PNG_1X1 as BlobPart], "l.png", { type: "image/png" })); return f; })() });
    const q = (await s.json("POST", "/api/v1/quotations", quotationBody(client.id, {
      campaignName: "=cmd|' /C calc'!A0 <script>alert(1)</script> हिन्दी €",
      terms: "Line one\nLine two\n" + "Very long terms sentence. ".repeat(400),
      items: Array.from({ length: 60 }, (_, i) => ({ platform: "@Instagram", name: `+Item ${i} ${"long name ".repeat(12)}`, quantity: 1 + i, unitRate: 100.55, description: "d ".repeat(200) })),
      packages: [{ name: "Bundle", individualValue: 5000, finalPrice: 4000, description: "bundle desc" }], discountAmount: 0, taxRate: 12.5,
    }))).body;
    return { s, q, client };
  }

  it("generates a multi-page PDF from hostile content and marks the quotation generated", async () => {
    const { s, q } = await quoteWithEverything();
    const r = await s.call("POST", `/api/v1/quotations/${q.id}/generate/pdf`);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(r.headers.get("content-disposition")).toMatch(/filename="quotation-QV-Q-\d{4}-[0-9A-F]{10}\.pdf"/);
    const bytes = new Uint8Array(await r.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const pages = new TextDecoder("latin1").decode(bytes).match(/\/Type\s*\/Page\b/g)!.length;
    expect(pages).toBeGreaterThan(2);
    expect((await s.json("GET", `/api/v1/quotations/${q.id}`)).body.quotation.status).toBe("Generated");
  });

  it("generates an Excel workbook with formulas, escaped content and print setup", async () => {
    const { s, q } = await quoteWithEverything();
    const r = await s.call("POST", `/api/v1/quotations/${q.id}/generate/xlsx`);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("spreadsheetml.sheet");
    const files = unzipSync(new Uint8Array(await r.arrayBuffer()));
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet4.xml"]));
    const workbook = strFromU8(files["xl/workbook.xml"]);
    for (const name of ["Quotation Summary", "Deliverables", "Packages", "Terms &amp; Conditions"]) expect(workbook).toContain(name);
    expect(workbook).toContain("_xlnm.Print_Area");
    const summary = strFromU8(files["xl/worksheets/sheet1.xml"]);
    expect(summary).toContain("<f>SUM(Deliverables!E2:E61)+SUM(Packages!C2:C2)</f>");
    expect(summary).toContain("&lt;script&gt;"); // escaped, never raw markup
    expect(summary).not.toContain("<script>");
    expect(summary).toMatch(/&apos;=cmd|'=cmd/); // formula-injection guard applied to the campaign name
    const items = strFromU8(files["xl/worksheets/sheet2.xml"]);
    expect(items).toContain("<f>ROUND(C2*D2,2)</f>");
    expect(items).toContain("'+Item 0");
    expect(items).toContain('<pane ySplit="1"');
    expect(strFromU8(files["xl/worksheets/sheet2.xml"])).toContain('fitToHeight="0"');
  });

  it("rejects unknown formats", async () => {
    const { s, q } = await quoteWithEverything();
    expect((await s.json("POST", `/api/v1/quotations/${q.id}/generate/docx`)).status).toBe(400);
  });
});

describe("email delivery", () => {
  const send = (key = "k1", extra = {}) => ({ recipient: "client@example.com", subject: "Your quotation", message: "Hello <b>there</b>", includeExcel: true, idempotencyKey: key, ...extra });

  it("sends PDF and Excel attachments once and replays safely on retry", async () => {
    const { s, client } = await seeded();
    const q = (await s.json("POST", "/api/v1/quotations", quotationBody(client.id))).body;
    const before = t.email.sent.length;
    const first = (await s.json("POST", `/api/v1/quotations/${q.id}/send`, send())).body;
    expect(first).toMatchObject({ status: "sent" });
    const retry = (await s.json("POST", `/api/v1/quotations/${q.id}/send`, send())).body;
    expect(retry).toMatchObject({ status: "sent", replayed: true, deliveryId: first.deliveryId });
    expect(t.email.sent.length).toBe(before + 1); // no duplicate email
    const mail = t.email.sent[before];
    expect(mail.to).toBe("client@example.com");
    expect(mail.attachments.map(a => a.name.split(".").pop())).toEqual(["pdf", "xlsx"]);
    expect(new TextDecoder().decode(mail.attachments[0].bytes.slice(0, 4))).toBe("%PDF");
    expect((await s.json("GET", `/api/v1/quotations/${q.id}`)).body.quotation.status).toBe("Sent");
    const [d] = await t.db.query<{ Status: string; ProviderMessageId: string }>(`SELECT "Status","ProviderMessageId" FROM "EmailDeliveries" WHERE "Id"=$1`, [first.deliveryId]);
    expect(d).toMatchObject({ Status: "sent", ProviderMessageId: `msg_${before + 1}` });
    expect((await s.json("POST", `/api/v1/quotations/${q.id}/status`, { status: "Accepted" })).status).toBe(200);
    expect((await s.json("POST", `/api/v1/quotations/${q.id}/send`, send("k2"))).status).toBe(409); // accepted quotations cannot be re-sent
  });

  it("validates recipients and records provider failures without leaking details", async () => {
    const failing = await setup({ failEmail: true });
    const { s } = await failing.register();
    const client = (await s.json("POST", "/api/v1/clients", { name: "C" })).body;
    const q = (await s.json("POST", "/api/v1/quotations", quotationBody(client.id))).body;
    expect((await s.json("POST", `/api/v1/quotations/${q.id}/send`, send("a", { recipient: "not-an-email" }))).status).toBe(400);
    const r = (await s.json("POST", `/api/v1/quotations/${q.id}/send`, send("b"))).body;
    expect(r.status).toBe("failed");
    expect(JSON.stringify(r)).not.toContain("provider down");
    const [row] = await failing.db.query<{ FailureReason: string }>(`SELECT "FailureReason" FROM "EmailDeliveries"`);
    expect(row.FailureReason).not.toContain("provider down");
    expect((await s.json("GET", `/api/v1/quotations/${q.id}`)).body.quotation.status).toBe("Draft");
  });
});

describe("starter services and per-user rate limit", () => {
  it("adds suggested services once, inactive and unpriced, for the user's currency", async () => {
    const { s } = await t.register();
    await s.json("PUT", "/api/v1/profile", { name: "A", currency: "USD", timezone: "UTC", quotationPrefix: "Q", brandColor: "#112233" });
    const first = await s.json("POST", "/api/v1/deliverables/starter");
    expect(first.status).toBe(201);
    const names = first.body.map((d: any) => `${d.platform}:${d.name}`);
    expect(names).toEqual(expect.arrayContaining(["Instagram:Reel", "Instagram:Collab Reel", "YouTube:Long-form Video", "LinkedIn:Article"]));
    expect(first.body.every((d: any) => d.active === false && d.defaultRate === 0 && d.currency === "USD")).toBe(true);
    const again = await s.json("POST", "/api/v1/deliverables/starter");
    expect(again.status).toBe(200);
    expect(again.body).toHaveLength(first.body.length); // idempotent: no duplicates
    const other = await t.register();
    expect((await other.s.json("GET", "/api/v1/deliverables")).body).toEqual([]); // not shared across tenants
  });

  it("throttles an abusive signed-in client with 429", async () => {
    const { s } = await t.register();
    const codes: number[] = [];
    // Fixed one-minute windows: 2x the limit + 2 requests guarantees one window exceeds it, even if a window boundary falls mid-test.
    for (let i = 0; i < 2 * USER_LIMIT_PER_MINUTE + 2; i++) codes.push((await s.json("GET", "/api/v1/auth/me")).status);
    expect(codes.slice(0, 200).every(c => c === 200)).toBe(true);
    expect(codes).toContain(429);
  });
});

describe("end-to-end workflow from the product brief", () => {
  it("register -> login -> profile -> service -> package -> client -> quotation -> total -> PDF -> Excel -> email", async () => {
    const s = new t.Session();
    const email = "e2e@example.com";
    expect((await s.json("POST", "/api/v1/auth/register", { email, password: "correct horse battery", displayName: "E2E" })).status).toBe(201);
    await s.json("POST", "/api/v1/auth/logout");
    expect((await s.json("GET", "/api/v1/auth/me")).status).toBe(401);
    expect((await s.json("POST", "/api/v1/auth/login", { email, password: "correct horse battery" })).status).toBe(200);

    expect((await s.json("PUT", "/api/v1/profile", { name: "E2E", businessName: "E2E Studio", currency: "INR", timezone: "Asia/Kolkata", quotationPrefix: "E2E", brandColor: "#0F766E", defaultTerms: "T", defaultPaymentTerms: "P" })).status).toBe(200);
    const reel = (await s.json("POST", "/api/v1/deliverables", { platform: "Instagram", name: "Reel", defaultRate: 15000, currency: "INR" })).body;
    const story = (await s.json("POST", "/api/v1/deliverables", { platform: "Instagram", name: "Story", defaultRate: 4000, currency: "INR" })).body;
    const pack = (await s.json("POST", "/api/v1/packages", { name: "Starter", discountAmount: 3000, items: [{ deliverableId: reel.id, quantity: 2 }, { deliverableId: story.id, quantity: 3 }] })).body;
    expect(pack.finalPrice).toBe(39000);
    const client = (await s.json("POST", "/api/v1/clients", { name: "Priya", company: "Acme", email: "priya@acme.test" })).body;

    const created = (await s.json("POST", "/api/v1/quotations", quotationBody(client.id, {
      items: [{ platform: "Instagram", name: "Reel", quantity: 2, unitRate: 15000 }, { platform: "Instagram", name: "Story", quantity: 3, unitRate: 4000 }, { platform: "YouTube", name: "Short", quantity: 1, unitRate: 8000 }],
      packages: [], discountAmount: 5000, taxRate: 18,
    }))).body;
    expect(created.totals).toMatchObject({ subtotal: 50000, discount: 5000, tax: 8100, total: 53100 });
    const withPackage = (await s.json("POST", "/api/v1/quotations", quotationBody(client.id, { items: [], packages: [{ name: pack.name, individualValue: pack.individualValue, finalPrice: pack.finalPrice }], discountAmount: 0, taxRate: 0 }))).body;
    expect(withPackage.totals.total).toBe(39000);

    const pdf = await s.call("POST", `/api/v1/quotations/${created.id}/generate/pdf`);
    expect(new TextDecoder().decode(new Uint8Array(await pdf.arrayBuffer()).slice(0, 4))).toBe("%PDF");
    const xlsx = await s.call("POST", `/api/v1/quotations/${created.id}/generate/xlsx`);
    expect(new TextDecoder().decode(new Uint8Array(await xlsx.arrayBuffer()).slice(0, 2))).toBe("PK");

    const before = t.email.sent.length;
    const attempt = { recipient: "priya@acme.test", subject: "Quote", message: "Hi", includeExcel: true, idempotencyKey: "e2e-1" };
    expect((await s.json("POST", `/api/v1/quotations/${created.id}/send`, attempt)).body.error.code).toBe("EMAIL_NOT_VERIFIED"); // bots cannot relay mail
    await t.db.query(`UPDATE "Users" SET "EmailVerified"=true WHERE "Email"=$1`, [email]);
    const sent = (await s.json("POST", `/api/v1/quotations/${created.id}/send`, attempt)).body;
    expect(sent.status).toBe("sent");
    expect(t.email.sent.length).toBe(before + 1);
    expect(t.email.sent[before].attachments).toHaveLength(2);
    expect((await s.json("GET", `/api/v1/quotations/${created.id}`)).body.quotation.status).toBe("Sent");
    const events = (await s.json("GET", `/api/v1/quotations/${created.id}/history`)).body.map((e: any) => e.type);
    expect(events).toEqual(expect.arrayContaining(["QUOTATION_CREATED", "QUOTATION_GENERATED", "QUOTATION_SENT"]));
    expect((await s.json("GET", "/api/v1/dashboard")).body.metrics).toMatchObject({ totalQuotations: 2, sent: 1, drafts: 1 });
  });
});

describe("trailing slashes", () => {
  it("serves list endpoints with or without a trailing slash (regression: lists showed 'couldn't find that item')", async () => {
    const { s } = await seeded();
    expect((await s.json("GET", "/api/v1/clients/?page=1&pageSize=20")).body.total).toBe(1);
    expect((await s.json("GET", "/api/v1/quotations/?page=1")).status).toBe(200);
    expect((await s.json("GET", "/api/v1/deliverables/")).status).toBe(200);
    expect((await new t.Session().json("GET", "/api/v1/clients/")).status).toBe(401); // still protected
  });
});

describe("permanent deletion keeps the database clean", () => {
  it("asks before deleting a client that has quotations, then removes everything with ?cascade=1", async () => {
    const { s, client } = await seeded();
    const q1 = (await s.json("POST", "/api/v1/quotations", quotationBody(client.id))).body;
    await s.json("POST", "/api/v1/quotations", quotationBody(client.id));
    await s.json("POST", `/api/v1/quotations/${q1.id}/send`, { recipient: "x@client.test", subject: "s", message: "m", includeExcel: false, idempotencyKey: "cas-1" });
    const blocked = await s.json("DELETE", `/api/v1/clients/${client.id}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toMatchObject({ code: "CLIENT_HAS_QUOTATIONS", details: { quotations: 2 } });
    expect((await s.json("GET", `/api/v1/clients/${client.id}`)).status).toBe(200); // nothing happened
    expect((await s.json("DELETE", `/api/v1/clients/${client.id}?cascade=1`)).status).toBe(204);
    expect(await t.db.query(`SELECT 1 FROM "Quotations" WHERE "ClientId"=$1`, [client.id])).toEqual([]);
    expect(await t.db.query(`SELECT 1 FROM "EmailDeliveries" WHERE "QuotationId"=$1`, [q1.id])).toEqual([]);
    expect((await s.json("GET", "/api/v1/quotations")).body.total).toBe(0);
  });

  it("protects services used in packages unless forced, and deletes packages outright", async () => {
    const { s } = await t.register();
    const reel = (await s.json("POST", "/api/v1/deliverables", { platform: "Instagram", name: "Reel", defaultRate: 100, currency: "INR" })).body;
    const story = (await s.json("POST", "/api/v1/deliverables", { platform: "Instagram", name: "Story", defaultRate: 50, currency: "INR" })).body;
    const pack = (await s.json("POST", "/api/v1/packages", { name: "P", items: [{ deliverableId: reel.id, quantity: 1 }, { deliverableId: story.id, quantity: 1 }] })).body;
    const blocked = await s.json("DELETE", `/api/v1/deliverables/${reel.id}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toMatchObject({ code: "SERVICE_IN_USE", details: { packages: 1 } });
    expect((await s.json("DELETE", `/api/v1/deliverables/${reel.id}?force=1`)).status).toBe(204);
    const after = (await s.json("GET", `/api/v1/packages/${pack.id}`)).body;
    expect(after.items.map((i: any) => i.name)).toEqual(["Story"]); // removed from the package, package kept
    expect(await t.db.query(`SELECT 1 FROM "Deliverables" WHERE "Id"=$1`, [reel.id])).toEqual([]);
    expect((await s.json("DELETE", `/api/v1/packages/${pack.id}`)).status).toBe(204);
    expect(await t.db.query(`SELECT 1 FROM "Packages" WHERE "Id"=$1`, [pack.id])).toEqual([]);
    expect(await t.db.query(`SELECT 1 FROM "PackageItem" WHERE "ServicePackageId"=$1`, [pack.id])).toEqual([]);
    expect((await s.json("DELETE", `/api/v1/deliverables/${story.id}`)).status).toBe(204); // unused now: no force needed
  });

  it("bulk-deletes only the caller's own quotations", async () => {
    const a = await seeded("Alice"), b = await seeded("Bob");
    const mine = await Promise.all([1, 2, 3].map(() => a.s.json("POST", "/api/v1/quotations", quotationBody(a.client.id))));
    const theirs = (await b.s.json("POST", "/api/v1/quotations", quotationBody(b.client.id))).body;
    const ids = [...mine.map(m => m.body.id), theirs.id]; // includes another tenant's id
    const result = await a.s.json("POST", "/api/v1/quotations/bulk-delete", { ids });
    expect(result.body).toEqual({ deleted: 3 });
    expect((await b.s.json("GET", `/api/v1/quotations/${theirs.id}`)).status).toBe(200); // untouched
    expect((await a.s.json("POST", "/api/v1/quotations/bulk-delete", { ids: [] })).status).toBe(400);
    expect((await a.s.json("POST", "/api/v1/quotations/bulk-delete", { ids: ["nope"] })).status).toBe(400);
    expect((await a.s.json("POST", "/api/v1/quotations/bulk-delete", { ids: Array.from({ length: 101 }, () => crypto.randomUUID()) })).status).toBe(400);
    expect((await new t.Session().json("POST", "/api/v1/quotations/bulk-delete", { ids })).status).toBe(401);
  });

  it("reports archived leftovers from older versions and purges them for good", async () => {
    const { s } = await t.register();
    const keep = (await s.json("POST", "/api/v1/clients", { name: "Keep" })).body;
    const old = (await s.json("POST", "/api/v1/clients", { name: "Old archived" })).body;
    await s.json("POST", "/api/v1/quotations", quotationBody(keep.id));
    await s.json("POST", "/api/v1/quotations", quotationBody(old.id));
    // simulate data archived by the previous soft-delete behaviour
    await t.db.query(`UPDATE "Clients" SET "DeletedAt"=now() WHERE "Id"=$1`, [old.id]);
    const before = (await s.json("GET", "/api/v1/account/storage")).body;
    expect(before).toMatchObject({ clients: 1, quotations: 1, archivedClients: 1, archivedQuotations: 1 });
    expect(before.archivedTotal).toBeGreaterThanOrEqual(2);
    expect((await s.json("POST", "/api/v1/account/purge-archived")).status).toBe(200);
    expect(await t.db.query(`SELECT 1 FROM "Clients" WHERE "Id"=$1`, [old.id])).toEqual([]);
    expect(await t.db.query(`SELECT 1 FROM "Quotations" WHERE "ClientId"=$1`, [old.id])).toEqual([]);
    expect((await s.json("GET", `/api/v1/clients/${keep.id}`)).status).toBe(200);
    expect((await s.json("GET", "/api/v1/account/storage")).body.archivedTotal).toBe(0);
  });
});
