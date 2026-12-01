import type { Db } from "./db";
import { MIGRATIONS } from "./migrations.generated";

/** One statement per query (the Neon HTTP driver runs a single statement per call). */
export const splitStatements = (sql: string): string[] =>
  sql.split(/;[ \t]*(?:\r?\n|$)/)
    .map(s => s.split("\n").filter(l => !l.trim().startsWith("--")).join("\n").trim())
    .filter(Boolean);

const checked = new Map<unknown, Promise<void>>();

/**
 * Applies pending, additive migrations once per Worker instance. Migrations are idempotent
 * (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS), so concurrent instances racing is harmless.
 * This removes the need to run a manual migration command after every deploy.
 */
export function ensureSchema(db: Db, key: unknown): Promise<void> {
  let pending = checked.get(key);
  if (!pending) {
    pending = apply(db).catch(error => { checked.delete(key); throw error; });
    checked.set(key, pending);
  }
  return pending;
}

async function apply(db: Db): Promise<void> {
  let applied: Set<string>;
  try {
    applied = new Set((await db.query<{ Name: string }>(`SELECT "Name" FROM "_worker_migrations"`)).map(r => r.Name));
  } catch {
    await db.query(`CREATE TABLE IF NOT EXISTS "_worker_migrations" ("Name" text PRIMARY KEY, "AppliedAt" timestamptz NOT NULL DEFAULT now())`);
    applied = new Set();
  }
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.name)) continue;
    await db.batch([
      ...splitStatements(migration.sql).map(text => ({ text })),
      { text: `INSERT INTO "_worker_migrations" ("Name") VALUES ($1) ON CONFLICT DO NOTHING`, params: [migration.name] },
    ]);
  }
}
