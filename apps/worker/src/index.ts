import { createApp } from "./app";
import { neonDb } from "./db";
import type { Env } from "./env";
import { KvFileStorage } from "./storage";
import { ensureSchema } from "./schema";
import { expireQuotations, purgeUnverifiedUsers } from "./accountOps";

const app = createApp();

export default {
  fetch: app.fetch,
  /**
   * Daily housekeeping (cron trigger). Deliberately infrequent so Neon's free compute can scale to zero:
   * clears stale rows, marks overdue quotations as Expired, and (optionally) removes abandoned sign-ups.
   */
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    const db = neonDb(env.DATABASE_URL);
    await ensureSchema(db, env.DATABASE_URL);
    await db.query(`DELETE FROM "RateLimits" WHERE "Window" < $1`, [Math.floor(Date.now() / 60000) - 60]);
    await db.query(`DELETE FROM "RefreshSessions" WHERE "ExpiresAt" < now() - interval '7 days'`);
    await db.query(`DELETE FROM "Invites" WHERE ("ExpiresAt" IS NOT NULL AND "ExpiresAt" < now() - interval '30 days') OR ("Uses" >= "MaxUses" AND "CreatedAt" < now() - interval '90 days')`);
    await expireQuotations(db);
    const days = Number(env.AUTO_PURGE_UNVERIFIED_DAYS);
    if (Number.isFinite(days) && days > 0) await purgeUnverifiedUsers(db, new KvFileStorage(env.FILES), Math.floor(days));
  },
} satisfies ExportedHandler<Env>;
