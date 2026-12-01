import { describe, expect, it } from "vitest";
import { quotationBody, setup } from "./helpers";
import { expireQuotations } from "../src/accountOps";
import { isDisposableEmail } from "../src/disposable";

const ADMIN = "owner@example.com";
const withAdmin = (extra: Record<string, string> = {}) => setup({ env: { ADMIN_EMAILS: ADMIN, ...extra } });

describe("signup control (the owner decides who can join)", () => {
  it("is open by default and reports its mode publicly", async () => {
    const t = await withAdmin();
    const anon = new t.Session();
    expect((await anon.json("GET", "/api/v1/auth/signup-config")).body).toEqual({ mode: "open" });
    expect((await t.register()).s).toBeTruthy();
  });

  it("can be closed from the environment or the admin page, and reopened live", async () => {
    const t = await withAdmin();
    const owner = await t.register("Owner", { email: ADMIN });
    expect((await owner.s.json("PUT", "/api/v1/admin/settings", { signupMode: "closed", maxUsers: 0 })).body.effective).toBe("closed");
    const anon = new t.Session();
    expect((await anon.json("GET", "/api/v1/auth/signup-config")).body).toEqual({ mode: "closed" });
    const refused = await anon.json("POST", "/api/v1/auth/register", { email: "late@example.com", password: "correct horse battery", displayName: "L" });
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe("SIGNUPS_CLOSED");
    expect(await t.db.query(`SELECT 1 FROM "Users" WHERE "Email"='late@example.com'`)).toEqual([]);
    await owner.s.json("PUT", "/api/v1/admin/settings", { signupMode: "open", maxUsers: 0 });
    expect((await anon.json("POST", "/api/v1/auth/register", { email: "late@example.com", password: "correct horse battery", displayName: "L" })).status).toBe(201);
    // the environment default applies until the admin saves something
    const closedByEnv = await setup({ env: { SIGNUP_MODE: "closed" } });
    expect((await new closedByEnv.Session().json("GET", "/api/v1/auth/signup-config")).body.mode).toBe("closed");
  });

  it("stops at a maximum number of accounts", async () => {
    const t = await withAdmin();
    const owner = await t.register("Owner", { email: ADMIN }); // 1 user
    await owner.s.json("PUT", "/api/v1/admin/settings", { signupMode: "open", maxUsers: 2 });
    expect((await t.register()).s).toBeTruthy(); // 2 users: now full
    const anon = new t.Session();
    expect((await anon.json("GET", "/api/v1/auth/signup-config")).body.mode).toBe("full");
    const refused = await anon.json("POST", "/api/v1/auth/register", { email: "third@example.com", password: "correct horse battery", displayName: "T" });
    expect(refused.body.error.code).toBe("SIGNUPS_FULL");
  });

  it("invite-only: needs a valid one-time code, which can never be reused or guessed", async () => {
    const t = await withAdmin();
    const owner = await t.register("Owner", { email: ADMIN });
    await owner.s.json("PUT", "/api/v1/admin/settings", { signupMode: "invite", maxUsers: 0 });
    const anon = new t.Session();
    expect((await anon.json("GET", "/api/v1/auth/signup-config")).body.mode).toBe("invite");
    const attempt = (email: string, inviteCode?: string) => anon.json("POST", "/api/v1/auth/register", { email, password: "correct horse battery", displayName: "G", inviteCode });
    expect((await attempt("a@example.com")).body.error.code).toBe("INVITE_INVALID");
    expect((await attempt("a@example.com", "QV-AAAA-BBBB-CCCC")).body.error.code).toBe("INVITE_INVALID");

    const invite = (await owner.s.json("POST", "/api/v1/admin/invites", { label: "Friend", maxUses: 1 })).body;
    expect(invite.code).toMatch(/^QV-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(JSON.stringify(await t.db.query(`SELECT "CodeHash" FROM "Invites"`))).not.toContain(invite.code); // only a hash is stored
    expect((await attempt("a@example.com", invite.code.toLowerCase())).status).toBe(201); // case-insensitive
    expect((await attempt("b@example.com", invite.code)).body.error.code).toBe("INVITE_INVALID"); // single use

    // a refused registration gives the seat back
    const shared = (await owner.s.json("POST", "/api/v1/admin/invites", { maxUses: 2 })).body;
    expect((await attempt("a@example.com", shared.code)).body.error.code).toBe("EMAIL_IN_USE");
    expect((await attempt("c@example.com", shared.code)).status).toBe(201);
    expect((await attempt("d@example.com", shared.code)).status).toBe(201);
    expect((await attempt("e@example.com", shared.code)).body.error.code).toBe("INVITE_INVALID");

    // expired invites are refused
    const old = (await owner.s.json("POST", "/api/v1/admin/invites", { maxUses: 5, expiresInDays: 1 })).body;
    await t.db.query(`UPDATE "Invites" SET "ExpiresAt"=now()-interval '1 hour' WHERE "Id"=$1`, [old.id]);
    expect((await attempt("f@example.com", old.code)).body.error.code).toBe("INVITE_INVALID");
    const list = (await owner.s.json("GET", "/api/v1/admin/invites")).body;
    expect(list.find((i: any) => i.id === old.id).expired).toBe(true);
    expect(JSON.stringify(list)).not.toContain("CodeHash");
    expect((await owner.s.json("DELETE", `/api/v1/admin/invites/${shared.id}`)).status).toBe(204);
  });

  it("blocks throwaway-mailbox domains unless allowed", async () => {
    expect(isDisposableEmail("x@mailinator.com")).toBe(true);
    expect(isDisposableEmail("x@sub.yopmail.com")).toBe(true);
    expect(isDisposableEmail("x@gmail.com")).toBe(false);
    const t = await withAdmin();
    const r = await new t.Session().json("POST", "/api/v1/auth/register", { email: "bot@mailinator.com", password: "correct horse battery", displayName: "B" });
    expect(r.body.error.code).toBe("DISPOSABLE_EMAIL");
    const lax = await setup({ env: { ALLOW_DISPOSABLE_EMAIL: "true" } });
    expect((await new lax.Session().json("POST", "/api/v1/auth/register", { email: "bot@mailinator.com", password: "correct horse battery", displayName: "B" })).status).toBe(201);
  });
});

describe("admin console", () => {
  it("is invisible to everyone except a VERIFIED administrator", async () => {
    const t = await withAdmin();
    const stranger = await t.register();
    const unverifiedOwner = await t.register("Owner", { email: ADMIN, verified: false });
    const anon = new t.Session();
    const paths = ["/overview", "/users", "/invites"];
    for (const p of paths) {
      expect((await anon.json("GET", "/api/v1/admin" + p)).status, "anonymous " + p).toBe(401);
      expect((await stranger.s.json("GET", "/api/v1/admin" + p)).status, "stranger " + p).toBe(404);
      expect((await unverifiedOwner.s.json("GET", "/api/v1/admin" + p)).status, "unverified owner " + p).toBe(404); // registering the owner's address first gains nothing
    }
    expect((await stranger.s.json("POST", "/api/v1/admin/cleanup", { unverifiedOlderThanDays: 1 })).status).toBe(404);
    expect((await stranger.s.json("PUT", "/api/v1/admin/settings", { signupMode: "closed", maxUsers: 0 })).status).toBe(404);
    expect((await stranger.s.json("GET", "/api/v1/auth/me")).body.isAdmin).toBe(false);
    expect((await unverifiedOwner.s.json("GET", "/api/v1/auth/me")).body.isAdmin).toBe(false);
    await t.db.query(`UPDATE "Users" SET "EmailVerified"=true WHERE "Email"=$1`, [ADMIN]);
    expect((await unverifiedOwner.s.json("GET", "/api/v1/auth/me")).body.isAdmin).toBe(true);
    expect((await unverifiedOwner.s.json("GET", "/api/v1/admin/overview")).status).toBe(200);
  });

  it("shows an overview and a searchable user list with usage counts", async () => {
    const t = await withAdmin();
    const owner = await t.register("Owner", { email: ADMIN });
    const maya = await t.register("Maya Singh", { email: "maya@example.com" });
    const client = (await maya.s.json("POST", "/api/v1/clients", { name: "C" })).body;
    await maya.s.json("POST", "/api/v1/quotations", quotationBody(client.id));
    await t.register("Quiet", { verified: false });
    const overview = (await owner.s.json("GET", "/api/v1/admin/overview")).body;
    expect(overview).toMatchObject({ users: 3, verified: 2, quotations: 1, clients: 1, signup: { mode: "open", effective: "open" } });
    expect(overview.databaseBytes).toBeGreaterThan(0);
    const found = (await owner.s.json("GET", "/api/v1/admin/users?query=maya")).body;
    expect(found.total).toBe(1);
    expect(found.items[0]).toMatchObject({ email: "maya@example.com", displayName: "Maya Singh", clients: 1, quotations: 1, emailVerified: true, isAdmin: false });
    expect(JSON.stringify(found)).not.toMatch(/passwordHash|PasswordHash/i);
    expect((await owner.s.json("GET", "/api/v1/admin/users?status=unverified")).body.total).toBe(1);
    expect((await owner.s.json("GET", "/api/v1/admin/users?query=%25")).body.total).toBe(0); // wildcard characters are escaped
  });

  it("disables users instantly (sessions and login), re-enables them, and protects administrators", async () => {
    const t = await withAdmin();
    const owner = await t.register("Owner", { email: ADMIN });
    const maya = await t.register("Maya", { email: "maya@example.com" });
    const [{ Id: mayaId }] = await t.db.query<{ Id: string }>(`SELECT "Id" FROM "Users" WHERE "Email"='maya@example.com'`);
    const [{ Id: ownerId }] = await t.db.query<{ Id: string }>(`SELECT "Id" FROM "Users" WHERE "Email"=$1`, [ADMIN]);
    expect((await maya.s.json("GET", "/api/v1/auth/me")).status).toBe(200);
    expect((await owner.s.json("POST", `/api/v1/admin/users/${mayaId}/disable`)).status).toBe(200);
    expect((await maya.s.json("GET", "/api/v1/auth/me")).status).toBe(401); // existing session is dead immediately
    const login = await new t.Session().json("POST", "/api/v1/auth/login", { email: "maya@example.com", password: "correct horse battery" });
    expect(login.status).toBe(401);
    expect(login.body.error.message).toBe("Email or password is incorrect."); // does not reveal that the account is disabled
    expect((await owner.s.json("POST", `/api/v1/admin/users/${mayaId}/enable`)).status).toBe(200);
    expect((await new t.Session().json("POST", "/api/v1/auth/login", { email: "maya@example.com", password: "correct horse battery" })).status).toBe(200);
    // administrators (including yourself) cannot be disabled or deleted from the console
    expect((await owner.s.json("POST", `/api/v1/admin/users/${ownerId}/disable`)).status).toBe(403);
    expect((await owner.s.json("DELETE", `/api/v1/admin/users/${ownerId}`)).status).toBe(403);
    expect((await owner.s.json("POST", `/api/v1/admin/users/${crypto.randomUUID()}/disable`)).status).toBe(404);
    const audit = (await t.db.query<{ Type: string }>(`SELECT "Type" FROM "AuditEvents" WHERE "UserId"=$1`, [ownerId])).map(r => r.Type);
    expect(audit).toEqual(expect.arrayContaining(["ADMIN_USER_DISABLED", "ADMIN_USER_ENABLED"]));
  });

  it("permanently deletes another user's account and data, leaving everyone else untouched", async () => {
    const t = await withAdmin();
    const owner = await t.register("Owner", { email: ADMIN });
    const maya = await t.register("Maya", { email: "maya@example.com" });
    const keep = await t.register("Keep");
    const client = (await maya.s.json("POST", "/api/v1/clients", { name: "Gone" })).body;
    await maya.s.json("POST", "/api/v1/quotations", quotationBody(client.id));
    const kept = (await keep.s.json("POST", "/api/v1/clients", { name: "Kept" })).body;
    const [{ Id }] = await t.db.query<{ Id: string }>(`SELECT "Id" FROM "Users" WHERE "Email"='maya@example.com'`);
    expect((await owner.s.json("DELETE", `/api/v1/admin/users/${Id}`)).status).toBe(204);
    expect(await t.db.query(`SELECT 1 FROM "Users" WHERE "Id"=$1`, [Id])).toEqual([]);
    expect(await t.db.query(`SELECT 1 FROM "Clients" WHERE "UserId"=$1`, [Id])).toEqual([]);
    expect(await t.db.query(`SELECT 1 FROM "Quotations" WHERE "UserId"=$1`, [Id])).toEqual([]);
    expect((await keep.s.json("GET", `/api/v1/clients/${kept.id}`)).status).toBe(200);
  });

  it("cleans up abandoned sign-ups: unverified, empty and old - nothing else", async () => {
    const t = await withAdmin();
    const owner = await t.register("Owner", { email: ADMIN });
    const stale = await t.register("Stale", { verified: false, email: "stale@example.com" });
    const fresh = await t.register("Fresh", { verified: false, email: "fresh@example.com" });
    const busy = await t.register("Busy", { verified: false, email: "busy@example.com" });
    const verified = await t.register("Verified", { email: "verified@example.com" });
    const client = (await busy.s.json("POST", "/api/v1/clients", { name: "C" })).body;
    await busy.s.json("POST", "/api/v1/quotations", quotationBody(client.id));
    await t.db.query(`UPDATE "Users" SET "CreatedAt"=now()-interval '40 days' WHERE "Email" IN ('stale@example.com','busy@example.com','verified@example.com')`);
    const result = await owner.s.json("POST", "/api/v1/admin/cleanup", { unverifiedOlderThanDays: 30 });
    expect(result.body).toEqual({ removed: 1 });
    expect((await stale.s.json("GET", "/api/v1/auth/me")).status).toBe(401); // gone
    for (const kept of [fresh, busy, verified]) expect((await kept.s.json("GET", "/api/v1/auth/me")).status).toBe(200);
    expect((await owner.s.json("POST", "/api/v1/admin/cleanup", { unverifiedOlderThanDays: 0 })).status).toBe(400);
  });

  it("validates settings input", async () => {
    const t = await withAdmin();
    const owner = await t.register("Owner", { email: ADMIN });
    for (const bad of [{ signupMode: "anyone", maxUsers: 0 }, { signupMode: "open", maxUsers: -1 }, { signupMode: "open", maxUsers: "lots" }, {}])
      expect((await owner.s.json("PUT", "/api/v1/admin/settings", bad)).status).toBe(400);
    expect((await owner.s.json("POST", "/api/v1/admin/invites", { maxUses: 0 })).status).toBe(400);
    expect((await owner.s.json("POST", "/api/v1/admin/invites", { maxUses: 5000 })).status).toBe(400);
  });
});

describe("per-account quotas", () => {
  it("stop one account from filling the shared database", async () => {
    const t = await withAdmin({ QUOTA_CLIENTS: "2", QUOTA_QUOTATIONS: "2", QUOTA_SERVICES: "5", QUOTA_PACKAGES: "1" });
    const { s } = await t.register();
    expect((await s.json("POST", "/api/v1/clients", { name: "1" })).status).toBe(201);
    const second = (await s.json("POST", "/api/v1/clients", { name: "2" })).body;
    const third = await s.json("POST", "/api/v1/clients", { name: "3" });
    expect(third.status).toBe(403);
    expect(third.body.error).toMatchObject({ code: "QUOTA_EXCEEDED", details: { limit: 2, resource: "clients" } });
    expect((await s.json("DELETE", `/api/v1/clients/${second.id}`)).status).toBe(204); // deleting frees the space
    const replacement = (await s.json("POST", "/api/v1/clients", { name: "3" })).body;
    const q = (await s.json("POST", "/api/v1/quotations", quotationBody(replacement.id))).body;
    expect((await s.json("POST", "/api/v1/quotations", quotationBody(replacement.id))).status).toBe(201);
    expect((await s.json("POST", "/api/v1/quotations", quotationBody(replacement.id))).body.error.code).toBe("QUOTA_EXCEEDED");
    expect((await s.json("POST", `/api/v1/quotations/${q.id}/duplicate`)).body.error.code).toBe("QUOTA_EXCEEDED");
    expect((await s.json("POST", "/api/v1/deliverables/starter")).body.error.code).toBe("QUOTA_EXCEEDED"); // 23 suggestions would exceed 5
    const d = (await s.json("POST", "/api/v1/deliverables", { platform: "Instagram", name: "Reel", defaultRate: 1, currency: "INR" })).body;
    expect((await s.json("POST", "/api/v1/packages", { name: "P", items: [{ deliverableId: d.id, quantity: 1 }] })).status).toBe(201);
    expect((await s.json("POST", "/api/v1/packages", { name: "P2", items: [{ deliverableId: d.id, quantity: 1 }] })).body.error.code).toBe("QUOTA_EXCEEDED");
  });

  it("are per account: another user is unaffected", async () => {
    const t = await withAdmin({ QUOTA_CLIENTS: "1" });
    const a = await t.register(), b = await t.register();
    await a.s.json("POST", "/api/v1/clients", { name: "A1" });
    expect((await a.s.json("POST", "/api/v1/clients", { name: "A2" })).status).toBe(403);
    expect((await b.s.json("POST", "/api/v1/clients", { name: "B1" })).status).toBe(201);
  });
});

describe("e-mail verification gate", () => {
  it("only verified accounts can send quotations; reset links and the environment switch can lift it", async () => {
    const t = await withAdmin();
    const { s, email } = await t.register("Asha", { verified: false });
    const client = (await s.json("POST", "/api/v1/clients", { name: "C" })).body;
    const q = (await s.json("POST", "/api/v1/quotations", quotationBody(client.id))).body;
    const send = (key: string) => s.json("POST", `/api/v1/quotations/${q.id}/send`, { recipient: "x@client.test", subject: "s", message: "m", includeExcel: false, idempotencyKey: key });
    const blocked = await send("v1");
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("EMAIL_NOT_VERIFIED");
    expect(t.email.sent).toHaveLength(0);
    // proving inbox ownership by completing a password reset verifies the address
    await t.db.query(`DELETE FROM "RateLimits"`);
    const mark = t.email.sent.length;
    await new t.Session().json("POST", "/api/v1/auth/forgot-password", { email });
    const token = decodeURIComponent(/#token=([^&\s]+)/.exec(t.email.sent[mark].text)![1]);
    expect((await new t.Session().json("POST", "/api/v1/auth/reset-password", { token, email, password: "another long password" })).status).toBe(200);
    const again = new t.Session();
    await again.json("POST", "/api/v1/auth/login", { email, password: "another long password" });
    expect((await again.json("POST", `/api/v1/quotations/${q.id}/send`, { recipient: "x@client.test", subject: "s", message: "m", includeExcel: false, idempotencyKey: "v2" })).body.status).toBe("sent");

    const lax = await setup({ env: { REQUIRE_VERIFIED_EMAIL: "false" } });
    const u = await lax.register("U", { verified: false });
    const c2 = (await u.s.json("POST", "/api/v1/clients", { name: "C" })).body;
    const q2 = (await u.s.json("POST", "/api/v1/quotations", quotationBody(c2.id))).body;
    expect((await u.s.json("POST", `/api/v1/quotations/${q2.id}/send`, { recipient: "x@client.test", subject: "s", message: "m", includeExcel: false, idempotencyKey: "v3" })).body.status).toBe("sent");
  });
});

describe("custom domains", () => {
  const ORIGINS = "https://quotevoice.onrender.com,https://quotevoice.codersvoice.me,https://app.test"; // app.test = the default origin used by the test sessions

  it("accepts every origin in ALLOWED_ORIGINS (CORS and CSRF) and refuses others", async () => {
    const t = await setup({ env: { ALLOWED_ORIGINS: ORIGINS, WEB_ORIGIN: "https://quotevoice.onrender.com" } });
    const { s } = await t.register();
    for (const origin of ["https://quotevoice.onrender.com", "https://quotevoice.codersvoice.me"]) {
      expect((await s.json("POST", "/api/v1/clients", { name: "ok " + origin }, { origin })).status, origin).toBe(201);
      const preflight = await t.app.fetch(new Request("https://api.test/api/v1/clients", { method: "OPTIONS", headers: { origin, "access-control-request-method": "POST" } }), t.env);
      expect(preflight.headers.get("access-control-allow-origin")).toBe(origin);
    }
    expect((await s.json("POST", "/api/v1/clients", { name: "x" }, { origin: "https://quotevoice.codersvoice.me.evil.test" })).status).toBe(403);
    expect((await s.json("POST", "/api/v1/clients", { name: "x" }, { origin: "http://quotevoice.codersvoice.me" })).status).toBe(403); // scheme must match
  });

  it("builds e-mailed links for the domain the user is actually on", async () => {
    const t = await setup({ env: { ALLOWED_ORIGINS: ORIGINS, WEB_ORIGIN: "https://quotevoice.onrender.com" } });
    const { email } = await t.register();
    const linkFor = async (origin: string | null) => {
      await t.db.query(`DELETE FROM "RateLimits"`);
      const mark = t.email.sent.length;
      await new t.Session().json("POST", "/api/v1/auth/forgot-password", { email }, { origin });
      return /(https?:\/\/\S+?)\/reset-password\//.exec(t.email.sent[mark].text)![1];
    };
    expect(await linkFor("https://quotevoice.codersvoice.me")).toBe("https://quotevoice.codersvoice.me");
    expect(await linkFor("https://quotevoice.onrender.com")).toBe("https://quotevoice.onrender.com");
    expect(await linkFor(null)).toBe("https://quotevoice.onrender.com"); // falls back to WEB_ORIGIN
  });
});

describe("files are cleaned up with their owners", () => {
  const jpeg = () => { const f = new FormData(); f.append("file", new File([Uint8Array.from([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5, 6]) as BlobPart], "l.jpg", { type: "image/jpeg" })); return f; };

  it("deletes a replaced logo and a deleted client's logo from storage", async () => {
    const t = await withAdmin();
    const { s } = await t.register();
    const first = (await s.json("POST", "/api/v1/profile/logo", undefined, { form: jpeg() })).body.logoUrl;
    expect((await new t.Session().call("GET", first)).status).toBe(200);
    const second = (await s.json("POST", "/api/v1/profile/logo", undefined, { form: jpeg() })).body.logoUrl;
    expect((await new t.Session().call("GET", first)).status).toBe(404); // old file removed
    expect((await new t.Session().call("GET", second)).status).toBe(200);

    const client = (await s.json("POST", "/api/v1/clients", { name: "Logo client" })).body;
    const clientLogo = (await s.json("POST", `/api/v1/clients/${client.id}/logo`, undefined, { form: jpeg() })).body.logoUrl;
    expect((await new t.Session().call("GET", clientLogo)).status).toBe(200);
    await s.json("DELETE", `/api/v1/clients/${client.id}`);
    expect((await new t.Session().call("GET", clientLogo)).status).toBe(404);
  });
});

describe("automatic expiry", () => {
  it("marks overdue sent/generated quotations as Expired once, leaving drafts and decided ones alone", async () => {
    const t = await withAdmin();
    const { s } = await t.register();
    const client = (await s.json("POST", "/api/v1/clients", { name: "C" })).body;
    const make = async (extra: Record<string, unknown> = {}) => (await s.json("POST", "/api/v1/quotations", quotationBody(client.id, { issueDate: "2020-01-01", expiryDate: "2020-02-01", ...extra }))).body;
    const draft = await make(), generated = await make(), sent = await make(), accepted = await make(), future = await make({ expiryDate: "2999-01-01" });
    for (const q of [generated, sent, accepted, future]) await s.json("POST", `/api/v1/quotations/${q.id}/generate/pdf`);
    await s.json("POST", `/api/v1/quotations/${sent.id}/send`, { recipient: "x@c.test", subject: "s", message: "m", includeExcel: false, idempotencyKey: "ex" });
    await s.json("POST", `/api/v1/quotations/${accepted.id}/send`, { recipient: "x@c.test", subject: "s", message: "m", includeExcel: false, idempotencyKey: "ex2" });
    await s.json("POST", `/api/v1/quotations/${accepted.id}/status`, { status: "Accepted" });
    expect(await expireQuotations(t.db)).toBe(2);
    expect(await expireQuotations(t.db)).toBe(0); // idempotent
    const status = async (q: { id: string }) => (await s.json("GET", `/api/v1/quotations/${q.id}`)).body.quotation.status;
    expect([await status(draft), await status(generated), await status(sent), await status(accepted), await status(future)]).toEqual(["Draft", "Expired", "Expired", "Accepted", "Generated"]);
    expect((await s.json("GET", `/api/v1/quotations/${sent.id}/history`)).body.map((e: any) => e.type)).toContain("QUOTATION_EXPIRED");
  });
});

describe("quotation reference and live PDF preview", () => {
  const base = { name: "A", currency: "INR", timezone: "UTC", quotationPrefix: "q", brandColor: "#112233" };

  it("stores a reference / PO number and carries it through duplicate", async () => {
    const t = await withAdmin();
    const { s } = await t.register();
    const client = (await s.json("POST", "/api/v1/clients", { name: "C" })).body;
    const q = (await s.json("POST", "/api/v1/quotations", quotationBody(client.id, { reference: "PO-7781" }))).body;
    expect((await s.json("GET", `/api/v1/quotations/${q.id}`)).body.quotation.reference).toBe("PO-7781");
    const copy = (await s.json("POST", `/api/v1/quotations/${q.id}/duplicate`)).body;
    expect((await s.json("GET", `/api/v1/quotations/${copy.id}`)).body.quotation.reference).toBe("PO-7781");
    expect((await s.json("PUT", `/api/v1/quotations/${q.id}`, quotationBody(client.id, { reference: "" }))).body.quotation.reference).toBeNull();
    expect((await s.json("POST", "/api/v1/quotations", quotationBody(client.id, { reference: "x".repeat(61) }))).status).toBe(400);
    const pdf = new TextDecoder("latin1").decode(new Uint8Array(await (await s.call("POST", `/api/v1/quotations/${(await s.json("POST", "/api/v1/quotations", quotationBody(client.id, { reference: "PO-7781" }))).body.id}/generate/pdf`)).arrayBuffer()));
    expect(pdf).toContain("PO-7781");
  });

  it("renders a sample PDF with the saved design, and previews unsaved changes without saving them", async () => {
    const t = await withAdmin();
    const { s } = await t.register();
    await s.json("PUT", "/api/v1/profile", { ...base, businessName: "Preview Studio", pdfTitle: "Estimate" });
    const text = async (body: unknown) => { const r = await s.call("POST", "/api/v1/quotations/preview/pdf", body); expect(r.status).toBe(200); expect(r.headers.get("content-type")).toBe("application/pdf"); return new TextDecoder("latin1").decode(new Uint8Array(await r.arrayBuffer())); };
    const saved = await text({});
    expect(saved).toContain("Estimate");
    expect(saved).toContain("Preview Studio");
    expect(saved).toContain("MediaBox [0 0 595.28 841.89]");
    const unsaved = await text({ overrides: { pdfTitle: "Proposal", pdfPaper: "Letter", pdfCurrencyStyle: "symbol", pdfTemplate: "modern" } });
    expect(unsaved).toContain("Proposal");
    expect(unsaved).toContain("MediaBox [0 0 612 792]");
    expect(unsaved).toContain("Rs ");
    expect((await s.json("GET", "/api/v1/profile")).body.pdfTitle).toBe("Estimate"); // nothing was saved
    expect((await s.call("POST", "/api/v1/quotations/preview/pdf", { overrides: { pdfTemplate: "neon" } })).status).toBe(400);
    expect((await new t.Session().call("POST", "/api/v1/quotations/preview/pdf", {})).status).toBe(401);
  });

  it("persists the design options and rejects invalid ones", async () => {
    const t = await withAdmin();
    const { s } = await t.register();
    const saved = (await s.json("PUT", "/api/v1/profile", { ...base, pdfTemplate: "minimal", pdfTitle: "Proposal", pdfPaper: "Letter", pdfDensity: "compact", pdfDateFormat: "iso",
      pdfCurrencyStyle: "symbol", pdfShowLineNumbers: false, pdfShowPlatformTags: false, pdfLogoPosition: "left", pdfLogoSize: "large", pdfWatermarkStatus: false })).body;
    expect(saved).toMatchObject({ pdfTemplate: "minimal", pdfTitle: "Proposal", pdfPaper: "Letter", pdfDensity: "compact", pdfDateFormat: "iso", pdfCurrencyStyle: "symbol",
      pdfShowLineNumbers: false, pdfShowPlatformTags: false, pdfLogoPosition: "left", pdfLogoSize: "large", pdfWatermarkStatus: false });
    expect((await s.json("PUT", "/api/v1/profile", { ...base, name: "renamed" })).body).toMatchObject({ name: "renamed", pdfTemplate: "minimal", pdfPaper: "Letter" }); // omitted = kept
    for (const bad of [{ pdfTemplate: "neon" }, { pdfPaper: "A0" }, { pdfDensity: "tiny" }, { pdfDateFormat: "dd" }, { pdfLogoSize: "huge" }, { pdfTitle: "x".repeat(25) }])
      expect((await s.json("PUT", "/api/v1/profile", { ...base, ...bad })).status, JSON.stringify(bad)).toBe(400);
  });
});
