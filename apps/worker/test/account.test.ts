import { beforeAll, describe, expect, it } from "vitest";
import { deriveAuthKey, quotationBody, setup } from "./helpers";
import { PUBLIC_ROUTES } from "../src/app";

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { t = await setup(); });

const key = (email: string, pw: string) => deriveAuthKey(email, pw);

describe("deny by default", () => {
  it("rejects anonymous access to every registered /api/v1 route that is not explicitly public", async () => {
    const anon = new t.Session();
    const uuid = "11111111-1111-4111-8111-111111111111";
    const routes = t.app.routes.filter(r => r.method !== "ALL" && r.path.startsWith("/api/v1") && !r.path.endsWith("/*"));
    expect(routes.length).toBeGreaterThan(40); // guard: the enumeration really sees the API
    const seen = new Set<string>(), leaked: string[] = [];
    for (const r of routes) {
      const path = r.path.replace(/:[a-zA-Z]+/g, p => (p === ":format" ? "pdf" : uuid)), id = `${r.method} ${path}`;
      if (seen.has(id)) continue;
      seen.add(id);
      if (PUBLIC_ROUTES.some(rx => rx.test(path))) continue;
      const res = await anon.call(r.method, path, r.method === "GET" ? undefined : {});
      if (res.status !== 401) leaked.push(`${id} -> ${res.status}`);
    }
    expect(leaked).toEqual([]);
  });

  it("keeps the public list to exactly the sign-in, recovery, logo and health routes", () => {
    const publicPaths = ["/api/v1/auth/register", "/api/v1/auth/login", "/api/v1/auth/refresh", "/api/v1/auth/logout", "/api/v1/auth/forgot-password",
      "/api/v1/auth/reset-password", "/api/v1/auth/verify-email", "/api/v1/files/" + "a".repeat(32), "/api/v1/health"];
    for (const p of publicPaths) expect(PUBLIC_ROUTES.some(r => r.test(p)), p).toBe(true);
    for (const p of ["/api/v1/auth/me", "/api/v1/account/export", "/api/v1/quotations", "/api/v1/auth/request-verification", "/api/v1/files/../x", "/api/v1/dashboard"])
      expect(PUBLIC_ROUTES.some(r => r.test(p)), p).toBe(false);
  });

  it("sends a locked-down CSP on API responses", async () => {
    const r = await new t.Session().call("GET", "/api/v1/health");
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(r.headers.get("permissions-policy")).toContain("camera=()");
  });
});

describe("password change", () => {
  it("requires the current password, signs out other devices, keeps this one, and rotates the credential", async () => {
    const { s, email } = await t.register();
    const other = new t.Session();
    await other.call("POST", "/api/v1/auth/login", { email, password: "correct horse battery" });
    expect((await other.json("GET", "/api/v1/auth/me")).status).toBe(200);

    const wrong = await s.json("POST", "/api/v1/account/change-password", { currentPassword: await key(email, "not my password"), newPassword: await key(email, "a brand new long password") });
    expect(wrong.status).toBe(403);
    expect(wrong.body.error.code).toBe("WRONG_PASSWORD");
    const same = await s.json("POST", "/api/v1/account/change-password", { currentPassword: await key(email, "correct horse battery"), newPassword: await key(email, "correct horse battery") });
    expect(same.status).toBe(400);

    const ok = await s.json("POST", "/api/v1/account/change-password", { currentPassword: await key(email, "correct horse battery"), newPassword: await key(email, "a brand new long password") });
    expect(ok.status).toBe(200);
    expect((await s.json("GET", "/api/v1/auth/me")).status).toBe(200); // this device stays signed in
    expect((await other.json("GET", "/api/v1/auth/me")).status).toBe(401); // the other one does not
    const fresh = new t.Session();
    expect((await fresh.json("POST", "/api/v1/auth/login", { email, password: "correct horse battery" })).status).toBe(401);
    expect((await fresh.json("POST", "/api/v1/auth/login", { email, password: "a brand new long password" })).status).toBe(200);
    const types = (await s.json("GET", "/api/v1/account/activity")).body.events.map((e: any) => e.type);
    expect(types).toEqual(expect.arrayContaining(["PASSWORD_CHANGED", "PASSWORD_CHANGE_FAILED", "LOGIN_SUCCESS"]));
  });

  it("rejects a raw (non-derived) password", async () => {
    const { s } = await t.register();
    const r = await s.json("POST", "/api/v1/account/change-password", { currentPassword: "correct horse battery", newPassword: "another long password" }, { rawPassword: true });
    expect(r.status).toBe(400);
  });
});

describe("sessions, activity, export and deletion", () => {
  it("signs out everywhere", async () => {
    const { s, email } = await t.register();
    const phone = new t.Session();
    await phone.call("POST", "/api/v1/auth/login", { email, password: "correct horse battery" });
    expect((await s.json("GET", "/api/v1/account/activity")).body.activeSessions).toBe(2);
    expect((await s.json("POST", "/api/v1/account/logout-all")).status).toBe(200);
    expect((await phone.json("GET", "/api/v1/auth/me")).status).toBe(401);
    expect((await s.json("GET", "/api/v1/auth/me")).status).toBe(401);
  });

  it("exports all of a user's data and nothing of anyone else's", async () => {
    const a = await t.register("Alice"), b = await t.register("Bob");
    const clientA = (await a.s.json("POST", "/api/v1/clients", { name: "Alice Client" })).body;
    await a.s.json("POST", "/api/v1/quotations", quotationBody(clientA.id));
    const clientB = (await b.s.json("POST", "/api/v1/clients", { name: "Bob Client" })).body;
    await b.s.json("POST", "/api/v1/quotations", quotationBody(clientB.id));
    const r = await a.s.call("GET", "/api/v1/account/export");
    expect(r.headers.get("content-disposition")).toContain("quotevoice-export.json");
    const data: any = await r.json();
    expect(data.account.email).toBe(a.email);
    expect(data.clients.map((c: any) => c.name)).toEqual(["Alice Client"]);
    expect(data.quotations).toHaveLength(1);
    expect(data.quotations[0].items).toHaveLength(3);
    expect(JSON.stringify(data)).not.toMatch(/PasswordHash|passwordHash|TokenHash|tokenHash/);
    expect(JSON.stringify(data)).not.toContain("Bob Client");
  });

  it("permanently deletes the account, its data and its logos, but only for the right user", async () => {
    const a = await t.register("Alice"), b = await t.register("Bob");
    const clientA = (await a.s.json("POST", "/api/v1/clients", { name: "Gone Client" })).body;
    await a.s.json("POST", "/api/v1/quotations", quotationBody(clientA.id));
    const clientB = (await b.s.json("POST", "/api/v1/clients", { name: "Kept Client" })).body;
    const form = new FormData();
    form.append("file", new File([Uint8Array.from([0xff, 0xd8, 0xff, 1, 2, 3, 4]) as BlobPart], "l.jpg", { type: "image/jpeg" }));
    const logo = (await a.s.json("POST", "/api/v1/profile/logo", undefined, { form })).body.logoUrl;
    expect((await new t.Session().call("GET", logo)).status).toBe(200);

    const bad = await a.s.json("POST", "/api/v1/account/delete", { email: a.email, password: "wrong wrong wrong", confirm: "DELETE" });
    expect(bad.status).toBe(403);
    expect((await a.s.json("POST", "/api/v1/account/delete", { email: a.email, password: "correct horse battery", confirm: "delete" })).status).toBe(400);
    expect((await a.s.json("POST", "/api/v1/account/delete", { email: a.email, password: "correct horse battery", confirm: "DELETE" })).status).toBe(200);

    expect((await a.s.json("GET", "/api/v1/auth/me")).status).toBe(401);
    expect((await new t.Session().json("POST", "/api/v1/auth/login", { email: a.email, password: "correct horse battery" })).status).toBe(401);
    expect(await t.db.query(`SELECT 1 FROM "Clients" WHERE "Name"='Gone Client'`)).toEqual([]);
    expect(await t.db.query(`SELECT 1 FROM "Quotations" WHERE "ClientId"=$1`, [clientA.id])).toEqual([]);
    expect(await t.db.query(`SELECT 1 FROM "Users" WHERE "Email"=$1`, [a.email])).toEqual([]);
    expect((await new t.Session().call("GET", logo)).status).toBe(404); // logo removed from storage
    expect((await b.s.json("GET", `/api/v1/clients/${clientB.id}`)).status).toBe(200); // other tenant untouched
    expect((await t.db.query(`SELECT 1 FROM "AuditEvents" WHERE "Type"='ACCOUNT_DELETED' AND "UserId" IS NULL`)).length).toBeGreaterThan(0);
  });
});

describe("business settings and numbering", () => {
  const base = { name: "A", currency: "INR", timezone: "UTC", quotationPrefix: "inv", brandColor: "#112233" };

  it("stores new settings, and a partial update from an older client cannot wipe them", async () => {
    const { s } = await t.register();
    const saved = (await s.json("PUT", "/api/v1/profile", {
      ...base, contactEmail: "hello@studio.test", defaultTaxRate: 18, defaultValidityDays: 14, defaultNotes: "Thanks!", paymentInstructions: "Bank: X",
      pdfFooterNote: "Thank you", showAmountInWords: false, showSignatureLine: false, emailSubjectTemplate: "Quote {number}", emailMessageTemplate: "Hi {client}", numberStyle: "sequential",
    })).body;
    expect(saved).toMatchObject({
      contactEmail: "hello@studio.test", defaultTaxRate: 18, defaultValidityDays: 14, defaultNotes: "Thanks!", paymentInstructions: "Bank: X",
      pdfFooterNote: "Thank you", showAmountInWords: false, showSignatureLine: false, emailSubjectTemplate: "Quote {number}", numberStyle: "sequential", quotationPrefix: "INV",
    });
    const older = (await s.json("PUT", "/api/v1/profile", { ...base, name: "A2" })).body; // omits every new field
    expect(older).toMatchObject({ name: "A2", defaultTaxRate: 18, paymentInstructions: "Bank: X", showAmountInWords: false, numberStyle: "sequential" });
    const cleared = (await s.json("PUT", "/api/v1/profile", { ...base, paymentInstructions: "" })).body; // explicit clear
    expect(cleared.paymentInstructions).toBeNull();
    for (const bad of [{ defaultTaxRate: 101 }, { defaultValidityDays: 0 }, { numberStyle: "chaos" }, { contactEmail: "nope" }])
      expect((await s.json("PUT", "/api/v1/profile", { ...base, ...bad })).status).toBe(400);
  });

  it("issues gap-free sequential numbers, even under concurrency, and separate sequences per user", async () => {
    const a = await t.register(), b = await t.register();
    await a.s.json("PUT", "/api/v1/profile", { ...base, quotationPrefix: "AA", numberStyle: "sequential" });
    await b.s.json("PUT", "/api/v1/profile", { ...base, quotationPrefix: "BB", numberStyle: "sequential" });
    const clientA = (await a.s.json("POST", "/api/v1/clients", { name: "C" })).body, clientB = (await b.s.json("POST", "/api/v1/clients", { name: "C" })).body;
    const year = new Date().getUTCFullYear();
    const made = await Promise.all([1, 2, 3, 4, 5].map(() => a.s.json("POST", "/api/v1/quotations", quotationBody(clientA.id))));
    expect(made.map(m => m.body.number).sort()).toEqual([1, 2, 3, 4, 5].map(n => `AA-${year}-000${n}`));
    expect((await b.s.json("POST", "/api/v1/quotations", quotationBody(clientB.id))).body.number).toBe(`BB-${year}-0001`);
    const dup = (await a.s.json("POST", `/api/v1/quotations/${made[0].body.id}/duplicate`)).body;
    expect(dup.number).toBe(`AA-${year}-0006`);
  });

  it("puts payment details and options into the PDF", async () => {
    const { s } = await t.register();
    await s.json("PUT", "/api/v1/profile", { ...base, paymentInstructions: "Account 99887766", pdfFooterNote: "Footer words", showAmountInWords: false });
    const client = (await s.json("POST", "/api/v1/clients", { name: "C" })).body;
    const q = (await s.json("POST", "/api/v1/quotations", quotationBody(client.id))).body;
    const pdf = new TextDecoder("latin1").decode(new Uint8Array(await (await s.call("POST", `/api/v1/quotations/${q.id}/generate/pdf`)).arrayBuffer()));
    expect(pdf).toContain("Account 99887766");
    expect(pdf).toContain("Footer words");
    expect(pdf).not.toContain("Amount payable in words");
  });
});

describe("lists and dashboard", () => {
  it("returns per-row totals, sorts, searches by client and counts quotations per client", async () => {
    const { s } = await t.register();
    const acme = (await s.json("POST", "/api/v1/clients", { name: "Priya Nair", company: "Acme Brands", email: "priya@acme.test" })).body;
    const zen = (await s.json("POST", "/api/v1/clients", { name: "Zed Zen", company: "Zenith" })).body;
    const q1 = (await s.json("POST", "/api/v1/quotations", quotationBody(acme.id, { campaignName: "Alpha", expiryDate: "2026-09-01" }))).body;
    await s.json("POST", "/api/v1/quotations", quotationBody(acme.id, { campaignName: "Beta", expiryDate: "2026-07-01", discountAmount: 0, taxRate: 0 }));
    await s.json("POST", "/api/v1/quotations", quotationBody(zen.id, { campaignName: "Gamma", expiryDate: "2026-08-01" }));

    const all = (await s.json("GET", "/api/v1/quotations?sort=expiry")).body;
    expect(all.items.map((q: any) => q.campaignName)).toEqual(["Beta", "Gamma", "Alpha"]);
    expect(all.items.find((q: any) => q.campaignName === "Alpha")).toMatchObject({ total: 53100, currency: "INR", client: "Priya Nair", company: "Acme Brands" });
    expect(all.items.find((q: any) => q.campaignName === "Beta").total).toBe(50000);
    expect((await s.json("GET", "/api/v1/quotations?query=zenith")).body.items.map((q: any) => q.campaignName)).toEqual(["Gamma"]); // searches the client's company
    expect((await s.json("GET", "/api/v1/quotations?query=priya")).body.total).toBe(2);
    expect((await s.json("GET", "/api/v1/quotations?sort=client")).body.items[0].client).toBe("Priya Nair");
    expect((await s.json("GET", "/api/v1/quotations?sort=bogus")).status).toBe(200); // unknown sort falls back safely

    const clients = (await s.json("GET", "/api/v1/clients?sort=company")).body;
    expect(clients.items.map((c: any) => [c.company, c.quotationCount])).toEqual([["Acme Brands", 2], ["Zenith", 1]]);
    expect((await s.json("GET", "/api/v1/clients?query=" + encodeURIComponent("priya@acme"))).body.total).toBe(1); // searches e-mail too

    await s.json("POST", `/api/v1/quotations/${q1.id}/generate/pdf`);
    await s.json("POST", `/api/v1/quotations/${q1.id}/send`, { recipient: "p@acme.test", subject: "s", message: "m", includeExcel: false, idempotencyKey: "k-dash" });
    await s.json("POST", `/api/v1/quotations/${q1.id}/status`, { status: "Accepted" });
    const d = (await s.json("GET", "/api/v1/dashboard")).body;
    expect(d.metrics).toMatchObject({ totalQuotations: 3, accepted: 1, acceptedValue: 53100, winRate: 100, quotedValue: 53100 + 50000 + 53100 });
    expect(d.trend).toHaveLength(6);
    // the trend is bucketed by issue date, so quotations dated outside the last six months are not counted
    expect(d.trend.reduce((n: number, m: any) => n + m.count, 0)).toBeLessThanOrEqual(3);
  });
});

describe("optional bot protection (Turnstile)", () => {
  it("is invisible when not configured, and mandatory on abuse-prone routes when configured", async () => {
    const off = await t.register(); // no TURNSTILE_SECRET: normal flow
    expect((await off.s.json("GET", "/api/v1/auth/me")).status).toBe(200);

    const on = await setup({ turnstile: true });
    const s = new on.Session();
    const creds = { email: "bot@example.com", password: "correct horse battery", displayName: "Bot" };
    const missing = await s.json("POST", "/api/v1/auth/register", creds);
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe("CAPTCHA_REQUIRED");
    const bad = await s.json("POST", "/api/v1/auth/register", { ...creds, turnstileToken: "forged" });
    expect(bad.body.error.code).toBe("CAPTCHA_FAILED");
    expect(await on.db.query(`SELECT 1 FROM "Users"`)).toEqual([]); // nothing was created
    expect((await s.json("POST", "/api/v1/auth/register", { ...creds, turnstileToken: "good-token" })).status).toBe(201);
    expect((await s.json("POST", "/api/v1/auth/login", { email: creds.email, password: creds.password })).body.error.code).toBe("CAPTCHA_REQUIRED");
    expect((await s.json("POST", "/api/v1/auth/login", { email: creds.email, password: creds.password, turnstileToken: "good-token" })).status).toBe(200);
    expect((await s.json("POST", "/api/v1/auth/forgot-password", { email: creds.email })).body.error.code).toBe("CAPTCHA_REQUIRED");
  });
});
