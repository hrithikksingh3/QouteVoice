import { createApp } from "./app";
import { neonDb } from "./db";
import type { Env } from "./env";

const app = createApp();

export default {
  fetch: app.fetch,
  /** Daily housekeeping (cron trigger). Deliberately infrequent so Neon's free compute can scale to zero. */
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    const db = neonDb(env.DATABASE_URL);
    await db.query(`DELETE FROM "RateLimits" WHERE "Window" < $1`, [Math.floor(Date.now() / 60000) - 60]);
    await db.query(`DELETE FROM "RefreshSessions" WHERE "ExpiresAt" < now() - interval '7 days'`);
  },
} satisfies ExportedHandler<Env>;
