import { Hono } from "hono";
import { deleteCookie } from "hono/cookie";
import { type AppEnv, body, rateLimit } from "../http";
import { auditQuery, camelDeep, withStatusName } from "../db";
import { HttpError } from "../errors";
import { changePasswordSchema, deleteAccountSchema } from "../schemas";
import { hashPassword, verifyPassword } from "../security";
import { deleteUserData } from "../accountOps";

/** Self-service account controls. Every route here is authenticated (deny-by-default in app.ts). */
export const account = new Hono<AppEnv>();

const wrongPassword = () => new HttpError(403, "WRONG_PASSWORD", "That password is not correct.");

async function currentHash(c: { var: AppEnv["Variables"] }): Promise<string> {
  const [user] = await c.var.deps.db.query<{ PasswordHash: string }>(`SELECT "PasswordHash" FROM "Users" WHERE "Id"=$1`, [c.var.userId]);
  if (!user) throw new HttpError(401, "UNAUTHORIZED", "Please sign in to continue.");
  return user.PasswordHash;
}

account.post("/change-password", async c => {
  await rateLimit(c, `pw:${c.var.userId}`, 5);
  const input = await body(c, changePasswordSchema);
  if (input.currentPassword === input.newPassword) throw new HttpError(400, "VALIDATION_ERROR", "Choose a password you have not used here before.");
  if (!(await verifyPassword(input.currentPassword, await currentHash(c)))) {
    await c.var.deps.db.query(`INSERT INTO "AuditEvents" ("Id","UserId","Type") VALUES ($1,$2,'PASSWORD_CHANGE_FAILED')`, [crypto.randomUUID(), c.var.userId]);
    throw wrongPassword();
  }
  await c.var.deps.db.batch([
    { text: `UPDATE "Users" SET "PasswordHash"=$2,"FailedLoginCount"=0,"LockedUntil"=NULL WHERE "Id"=$1`, params: [c.var.userId, await hashPassword(input.newPassword)] },
    // Every other device is signed out; this one keeps its session.
    { text: `UPDATE "RefreshSessions" SET "RevokedAt"=now() WHERE "UserId"=$1 AND "RevokedAt" IS NULL AND "Id"<>$2::uuid`, params: [c.var.userId, c.var.sessionId] },
    auditQuery(c.var.userId, "PASSWORD_CHANGED"),
  ]);
  return c.json({ success: true });
});

account.post("/logout-all", async c => {
  await c.var.deps.db.batch([
    { text: `UPDATE "RefreshSessions" SET "RevokedAt"=now() WHERE "UserId"=$1 AND "RevokedAt" IS NULL`, params: [c.var.userId] },
    auditQuery(c.var.userId, "SESSIONS_REVOKED"),
  ]);
  deleteCookie(c, "qv_access", { path: "/api" });
  deleteCookie(c, "qv_refresh", { path: "/api" });
  return c.json({ success: true });
});

account.get("/activity", async c => {
  const rows = await c.var.deps.db.query(
    `SELECT to_jsonb(x) AS doc FROM (SELECT "Type","CreatedAt" FROM "AuditEvents" WHERE "UserId"=$1 ORDER BY "CreatedAt" DESC LIMIT 40) x`, [c.var.userId]);
  const [sessions] = await c.var.deps.db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM "RefreshSessions" WHERE "UserId"=$1 AND "RevokedAt" IS NULL AND "ExpiresAt">now()`, [c.var.userId]);
  return c.json({ activeSessions: sessions?.n ?? 0, events: rows.map(r => camelDeep(r.doc)) });
});

/** Everything we hold about the user, as one downloadable JSON file (data portability). */
account.get("/export", async c => {
  const u = c.var.userId, db = c.var.deps.db;
  const own = (table: string, extra = "") => ({ text: `SELECT to_jsonb(t.*) AS doc FROM "${table}" t WHERE t."UserId"=$1 ${extra}`, params: [u] });
  const [users, profile, clients, deliverables, packages, platforms, socials, quotes, audit] = await db.batch([
    { text: `SELECT to_jsonb(x) AS doc FROM (SELECT "Email","DisplayName","EmailVerified","CreatedAt" FROM "Users" WHERE "Id"=$1) x`, params: [u] },
    own("Profiles"), own("Clients"), own("Deliverables"), own("Packages"), own("SocialPlatforms"), own("SocialProfiles"),
    { text: `SELECT to_jsonb(q.*) || jsonb_build_object(
        'Items', COALESCE((SELECT jsonb_agg(to_jsonb(i.*) ORDER BY i."Position") FROM "QuotationItem" i WHERE i."QuotationId"=q."Id"),'[]'::jsonb),
        'Packages', COALESCE((SELECT jsonb_agg(to_jsonb(p.*) ORDER BY p."Position") FROM "QuotationPackage" p WHERE p."QuotationId"=q."Id"),'[]'::jsonb)) AS doc
      FROM "Quotations" q WHERE q."UserId"=$1 ORDER BY q."CreatedAt"`, params: [u] },
    { text: `SELECT to_jsonb(x) AS doc FROM (SELECT "Type","EntityType","CreatedAt" FROM "AuditEvents" WHERE "UserId"=$1 ORDER BY "CreatedAt") x`, params: [u] },
  ]);
  const list = (rows: Record<string, unknown>[]) => rows.map(r => camelDeep(r.doc));
  const data = {
    exportedAt: new Date().toISOString(), account: camelDeep(users[0]?.doc), profile: camelDeep(profile[0]?.doc),
    clients: list(clients), services: list(deliverables), packages: list(packages), platforms: list(platforms), socialProfiles: list(socials),
    quotations: list(quotes).map(withStatusName), activity: list(audit),
  };
  await db.query(`INSERT INTO "AuditEvents" ("Id","UserId","Type") VALUES ($1,$2,'DATA_EXPORTED')`, [crypto.randomUUID(), u]);
  return new Response(JSON.stringify(data, null, 2), { headers: {
    "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="quotevoice-export.json"', "Cache-Control": "no-store",
  } });
});

/** Permanent deletion. Requires the password and the literal word DELETE. */
account.post("/delete", async c => {
  await rateLimit(c, `del:${c.var.userId}`, 3);
  const input = await body(c, deleteAccountSchema);
  if (!(await verifyPassword(input.password, await currentHash(c)))) throw wrongPassword();
  await deleteUserData(c.var.deps.db, c.var.deps.files, c.var.userId);
  deleteCookie(c, "qv_access", { path: "/api" });
  deleteCookie(c, "qv_refresh", { path: "/api" });
  return c.json({ success: true });
});

/** What the user stores, and how much of it is "archived" leftovers that can be purged. */
account.get("/storage", async c => {
  const [row] = await c.var.deps.db.query<Record<string, number>>(
    `SELECT
       (SELECT count(*)::int FROM "Clients" WHERE "UserId"=$1 AND "DeletedAt" IS NULL) AS clients,
       (SELECT count(*)::int FROM "Deliverables" WHERE "UserId"=$1 AND "DeletedAt" IS NULL) AS services,
       (SELECT count(*)::int FROM "Packages" WHERE "UserId"=$1 AND "DeletedAt" IS NULL) AS packages,
       (SELECT count(*)::int FROM "Quotations" q WHERE q."UserId"=$1 AND q."DeletedAt" IS NULL AND q."ClientId" NOT IN (SELECT "Id" FROM "Clients" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL)) AS quotations,
       (SELECT count(*)::int FROM "Clients" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL) AS "archivedClients",
       (SELECT count(*)::int FROM "Quotations" q WHERE q."UserId"=$1 AND (q."DeletedAt" IS NOT NULL OR q."ClientId" IN (SELECT "Id" FROM "Clients" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL))) AS "archivedQuotations",
       (SELECT count(*)::int FROM "Deliverables" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL) AS "archivedServices",
       (SELECT count(*)::int FROM "Packages" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL) AS "archivedPackages",
       (SELECT count(*)::int FROM "SocialPlatforms" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL) + (SELECT count(*)::int FROM "SocialProfiles" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL) AS "archivedOther"`, [c.var.userId]);
  const archived = row.archivedClients + row.archivedQuotations + row.archivedServices + row.archivedPackages + row.archivedOther;
  return c.json({ ...row, archivedTotal: archived });
});

/** Permanently removes everything previously "archived" (older versions of the app only hid items). */
account.post("/purge-archived", async c => {
  const u = c.var.userId;
  const doomed = `SELECT "Id" FROM "Quotations" WHERE "UserId"=$1 AND ("DeletedAt" IS NOT NULL OR "ClientId" IN (SELECT "Id" FROM "Clients" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL))`;
  await c.var.deps.db.batch([
    { text: `DELETE FROM "EmailDeliveries" WHERE "QuotationId" IN (${doomed})`, params: [u] },
    { text: `DELETE FROM "Quotations" WHERE "Id" IN (${doomed})`, params: [u] },
    { text: `DELETE FROM "Clients" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL`, params: [u] },
    { text: `DELETE FROM "Packages" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL`, params: [u] },
    { text: `DELETE FROM "Deliverables" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL`, params: [u] },
    { text: `DELETE FROM "SocialPlatforms" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL`, params: [u] },
    { text: `DELETE FROM "SocialProfiles" WHERE "UserId"=$1 AND "DeletedAt" IS NOT NULL`, params: [u] },
    auditQuery(u, "ARCHIVED_PURGED"),
  ]);
  return c.json({ success: true });
});
