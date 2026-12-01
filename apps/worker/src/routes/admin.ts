import { Hono } from "hono";
import { z } from "zod";
import { type AppEnv, type Ctx, body, likePattern, pageParams, uuidParam } from "../http";
import { HttpError, notFound } from "../errors";
import { auditQuery, camelDeep } from "../db";
import { SIGNUP_MODES, adminEmails, loadSignupConfig, normalizeInvite, saveSignupConfig } from "../appSettings";
import { deleteUserData, purgeUnverifiedUsers } from "../accountOps";
import { sha256Hex } from "../security";

/**
 * Owner tools. Every route needs (1) a normal session, (2) an e-mail listed in ADMIN_EMAILS and (3) that
 * e-mail to be VERIFIED, so nobody can become admin by registering the owner's address first.
 * Non-admins get a plain 404 so the routes are not even discoverable.
 */
export const admin = new Hono<AppEnv>();

admin.use("*", async (c, next) => {
  const [me] = await c.var.deps.db.query<{ Email: string; EmailVerified: boolean }>(`SELECT "Email","EmailVerified" FROM "Users" WHERE "Id"=$1`, [c.var.userId]);
  if (!me || !me.EmailVerified || !adminEmails(c.env).includes(me.Email.toLowerCase())) throw notFound();
  await next();
});

/** The owner's own account (and other admins) cannot be disabled or deleted from here. */
async function targetUser(c: Ctx, id: string) {
  const [user] = await c.var.deps.db.query<{ Id: string; Email: string }>(`SELECT "Id","Email" FROM "Users" WHERE "Id"=$1`, [id]);
  if (!user) throw notFound();
  if (user.Id === c.var.userId || adminEmails(c.env).includes(user.Email.toLowerCase()))
    throw new HttpError(403, "FORBIDDEN", "Administrator accounts cannot be changed from here.");
  return user;
}

admin.get("/overview", async c => {
  const [o] = await c.var.deps.db.query<Record<string, number>>(
    `SELECT (SELECT count(*)::int FROM "Users") AS "users",
            (SELECT count(*)::int FROM "Users" WHERE "EmailVerified") AS "verified",
            (SELECT count(*)::int FROM "Users" WHERE "DisabledAt" IS NOT NULL) AS "disabled",
            (SELECT count(*)::int FROM "Users" WHERE "CreatedAt" > now() - interval '24 hours') AS "signups24h",
            (SELECT count(*)::int FROM "Users" WHERE "CreatedAt" > now() - interval '7 days') AS "signups7d",
            (SELECT count(*)::int FROM "Users" WHERE "LastLoginAt" > now() - interval '7 days') AS "active7d",
            (SELECT count(*)::int FROM "Clients") AS "clients",
            (SELECT count(*)::int FROM "Quotations") AS "quotations",
            (SELECT count(*)::int FROM "EmailDeliveries" WHERE "Status"='sent' AND "CreatedAt" > now() - interval '7 days') AS "emailsSent7d",
            (SELECT count(*)::int FROM "EmailDeliveries" WHERE "Status"='failed' AND "CreatedAt" > now() - interval '7 days') AS "emailsFailed7d",
            (SELECT count(*)::int FROM "AuditEvents" WHERE "Type"='LOGIN_FAILED' AND "CreatedAt" > now() - interval '24 hours') AS "failedLogins24h",
            pg_database_size(current_database())::bigint::float8 AS "databaseBytes"`);
  const cfg = await loadSignupConfig(c.var.deps.db, c.env);
  return c.json({ ...o, signup: { mode: cfg.mode, maxUsers: cfg.maxUsers, effective: cfg.effective }, databaseLimitBytes: 512 * 1024 * 1024 });
});

admin.get("/users", async c => {
  const { page, pageSize, offset } = pageParams(c);
  const term = c.req.query("query")?.trim();
  const params: unknown[] = [];
  let where = "TRUE";
  if (term) { params.push(likePattern(term)); where = `(u."Email" ILIKE $1 OR u."DisplayName" ILIKE $1)`; }
  const status = c.req.query("status");
  if (status === "unverified") where += ` AND NOT u."EmailVerified"`;
  if (status === "disabled") where += ` AND u."DisabledAt" IS NOT NULL`;
  const order = ({ newest: `u."CreatedAt" DESC`, oldest: `u."CreatedAt"`, active: `u."LastLoginAt" DESC NULLS LAST`, email: `u."Email"` } as Record<string, string>)[c.req.query("sort") ?? "newest"] ?? `u."CreatedAt" DESC`;
  const [rows, count] = await c.var.deps.db.batch([
    { text: `SELECT to_jsonb(x) AS doc FROM (SELECT u."Id", u."Email", u."DisplayName", u."EmailVerified", u."CreatedAt", u."LastLoginAt", u."DisabledAt",
               (SELECT count(*)::int FROM "Clients" c WHERE c."UserId"=u."Id") AS "Clients", (SELECT count(*)::int FROM "Quotations" q WHERE q."UserId"=u."Id") AS "Quotations"
             FROM "Users" u WHERE ${where} ORDER BY ${order} LIMIT ${pageSize} OFFSET ${offset}) x`, params },
    { text: `SELECT count(*)::int AS n FROM "Users" u WHERE ${where}`, params },
  ]);
  const admins = adminEmails(c.env);
  return c.json({ items: rows.map(r => { const u = camelDeep(r.doc); return { ...u, isAdmin: admins.includes(String(u.email).toLowerCase()) }; }), total: count[0].n, page, pageSize });
});

admin.post("/users/:id/disable", async c => {
  const user = await targetUser(c, uuidParam(c));
  await c.var.deps.db.batch([
    { text: `UPDATE "Users" SET "DisabledAt"=now() WHERE "Id"=$1`, params: [user.Id] },
    { text: `UPDATE "RefreshSessions" SET "RevokedAt"=now() WHERE "UserId"=$1 AND "RevokedAt" IS NULL`, params: [user.Id] },
    auditQuery(c.var.userId, "ADMIN_USER_DISABLED", "User", user.Id),
  ]);
  return c.json({ success: true });
});

admin.post("/users/:id/enable", async c => {
  const user = await targetUser(c, uuidParam(c));
  await c.var.deps.db.batch([
    { text: `UPDATE "Users" SET "DisabledAt"=NULL WHERE "Id"=$1`, params: [user.Id] },
    auditQuery(c.var.userId, "ADMIN_USER_ENABLED", "User", user.Id),
  ]);
  return c.json({ success: true });
});

admin.delete("/users/:id", async c => {
  const user = await targetUser(c, uuidParam(c));
  await deleteUserData(c.var.deps.db, c.var.deps.files, user.Id, [auditQuery(c.var.userId, "ADMIN_USER_DELETED", "User", user.Id)]);
  return c.body(null, 204);
});

/** Deletes accounts that never verified their email and never made a quotation. */
admin.post("/cleanup", async c => {
  const { unverifiedOlderThanDays } = await body(c, z.object({ unverifiedOlderThanDays: z.coerce.number().int().min(1).max(365) }));
  const removed = await purgeUnverifiedUsers(c.var.deps.db, c.var.deps.files, unverifiedOlderThanDays);
  await c.var.deps.db.query(`INSERT INTO "AuditEvents" ("Id","UserId","Type","Metadata") VALUES ($1,$2,'ADMIN_CLEANUP',$3)`, [crypto.randomUUID(), c.var.userId, `removed=${removed}`]);
  return c.json({ removed });
});

admin.put("/settings", async c => {
  const input = await body(c, z.object({ signupMode: z.enum(SIGNUP_MODES), maxUsers: z.coerce.number().int().min(0).max(1_000_000) }));
  await saveSignupConfig(c.var.deps.db, input.signupMode, input.maxUsers);
  await c.var.deps.db.query(`INSERT INTO "AuditEvents" ("Id","UserId","Type","Metadata") VALUES ($1,$2,'ADMIN_SETTINGS_CHANGED',$3)`, [crypto.randomUUID(), c.var.userId, `${input.signupMode},max=${input.maxUsers}`]);
  const cfg = await loadSignupConfig(c.var.deps.db, c.env);
  return c.json({ mode: cfg.mode, maxUsers: cfg.maxUsers, effective: cfg.effective });
});

// ---- invitation codes (shown once; only a hash is stored) ----
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
const newCode = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = Array.from(bytes, b => ALPHABET[b % ALPHABET.length]).join("");
  return `QV-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
};

admin.get("/invites", async c => {
  const rows = await c.var.deps.db.query(`SELECT to_jsonb(x) AS doc FROM (SELECT "Id","Label","MaxUses","Uses","ExpiresAt","CreatedAt",
    ("Uses">="MaxUses") AS "Used", ("ExpiresAt" IS NOT NULL AND "ExpiresAt"<now()) AS "Expired" FROM "Invites" ORDER BY "CreatedAt" DESC LIMIT 200) x`);
  return c.json(rows.map(r => camelDeep(r.doc)));
});

admin.post("/invites", async c => {
  const input = await body(c, z.object({
    label: z.string().trim().max(60).optional().transform(v => v || null),
    maxUses: z.coerce.number().int().min(1).max(1000).default(1),
    expiresInDays: z.coerce.number().int().min(0).max(365).default(0),
  }));
  const code = newCode();
  const id = crypto.randomUUID();
  await c.var.deps.db.batch([
    { text: `INSERT INTO "Invites" ("Id","CodeHash","Label","MaxUses","ExpiresAt") VALUES ($1,$2,$3,$4, CASE WHEN $5::int>0 THEN now()+make_interval(days => $5::int) END)`,
      params: [id, await sha256Hex(normalizeInvite(code)), input.label, input.maxUses, input.expiresInDays] },
    auditQuery(c.var.userId, "ADMIN_INVITE_CREATED", "Invite", id),
  ]);
  return c.json({ id, code }, 201); // the only time the code is ever visible
});

admin.delete("/invites/:id", async c => {
  const [gone] = await c.var.deps.db.batch([
    { text: `DELETE FROM "Invites" WHERE "Id"=$1 RETURNING "Id"`, params: [uuidParam(c)] },
  ]);
  if (!gone.length) throw notFound();
  return c.body(null, 204);
});
