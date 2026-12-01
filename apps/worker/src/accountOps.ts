import type { Db, Query } from "./db";
import type { FileStorage } from "./storage";

/** Everything that permanently removes a user's data. One implementation, used by self-service deletion, the admin page and the daily clean-up. */
export function userDeletionQueries(userId: string): Query[] {
  const u = [userId];
  return [
    { text: `DELETE FROM "EmailDeliveries" WHERE "QuotationId" IN (SELECT "Id" FROM "Quotations" WHERE "UserId"=$1)`, params: u },
    { text: `DELETE FROM "Quotations" WHERE "UserId"=$1`, params: u },
    { text: `DELETE FROM "Packages" WHERE "UserId"=$1`, params: u },
    { text: `DELETE FROM "Deliverables" WHERE "UserId"=$1`, params: u },
    { text: `DELETE FROM "Clients" WHERE "UserId"=$1`, params: u },
    { text: `DELETE FROM "SocialProfiles" WHERE "UserId"=$1`, params: u },
    { text: `DELETE FROM "SocialPlatforms" WHERE "UserId"=$1`, params: u },
    { text: `DELETE FROM "Profiles" WHERE "UserId"=$1`, params: u },
    { text: `DELETE FROM "RefreshSessions" WHERE "UserId"=$1`, params: u },
    { text: `DELETE FROM "AuditEvents" WHERE "UserId"=$1`, params: u },
    { text: `DELETE FROM "Users" WHERE "Id"=$1`, params: u },
    // Anonymous tombstone: proves a deletion happened without keeping any personal data.
    { text: `INSERT INTO "AuditEvents" ("Id","Type") VALUES ($1,'ACCOUNT_DELETED')`, params: [crypto.randomUUID()] },
  ];
}

export async function deleteUserData(db: Db, files: FileStorage, userId: string, extra: Query[] = []): Promise<void> {
  await db.batch([...userDeletionQueries(userId), ...extra]);
  await files.deleteByOwner(userId).catch(() => undefined); // best effort: logos are not personal records
}

/** Accounts that never verified their email, never made a quotation, and are older than N days (bot sign-ups, abandoned tests). */
export async function purgeUnverifiedUsers(db: Db, files: FileStorage, olderThanDays: number, limit = 200): Promise<number> {
  const rows = await db.query<{ Id: string }>(
    `SELECT u."Id" FROM "Users" u WHERE NOT u."EmailVerified" AND u."CreatedAt" < now() - make_interval(days => $1::int)
       AND NOT EXISTS (SELECT 1 FROM "Quotations" q WHERE q."UserId"=u."Id") ORDER BY u."CreatedAt" LIMIT ${Math.max(1, Math.min(500, limit))}`, [olderThanDays]);
  for (const row of rows) await deleteUserData(db, files, row.Id);
  return rows.length;
}

/** Marks quotations whose valid-until date has passed as Expired (daily clean-up), recording an audit event for each. */
export async function expireQuotations(db: Db): Promise<number> {
  const rows = await db.query<{ n: number }>(
    `WITH expired AS (
       UPDATE "Quotations" SET "Status"=6, "UpdatedAt"=now()
       WHERE "Status" IN (1,2,3) AND "ExpiryDate" < current_date AND "DeletedAt" IS NULL RETURNING "Id","UserId"),
     logged AS (INSERT INTO "AuditEvents" ("Id","UserId","Type","EntityType","EntityId")
       SELECT gen_random_uuid(), "UserId", 'QUOTATION_EXPIRED', 'Quotation', "Id" FROM expired RETURNING 1)
     SELECT count(*)::int AS n FROM expired`);
  return rows[0]?.n ?? 0;
}
