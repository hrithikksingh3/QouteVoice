// Applies apps/worker/migrations/*.sql to the database in DATABASE_URL (Neon).
// Usage: DATABASE_URL=postgres://... node scripts/migrate.mjs
// (DATABASE_URL may also be set in apps/worker/.dev.vars.)
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { neon } from '@neondatabase/serverless';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let url = process.env.DATABASE_URL;
const devVars = path.join(root, 'apps/worker/.dev.vars');
if (!url && existsSync(devVars)) {
  const m = readFileSync(devVars, 'utf8').match(/^DATABASE_URL=(.*)$/m);
  if (m) url = m[1].trim().replace(/^(['"])(.*)\1$/, '$2');
}
if (!url) { console.error('Set DATABASE_URL (Neon connection string).'); process.exit(1); }
const sql = neon(url);
const dir = path.join(root, 'apps/worker/migrations');
await sql.query('CREATE TABLE IF NOT EXISTS "_worker_migrations" ("Name" text PRIMARY KEY, "AppliedAt" timestamptz NOT NULL DEFAULT now())');
const done = new Set((await sql.query('SELECT "Name" FROM "_worker_migrations"')).map(r => r.Name));
for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
  if (done.has(file)) { console.log('skip   ', file); continue; }
  // The HTTP driver runs one statement per query: split on a terminator at end of line.
  const statements = readFileSync(path.join(dir, file), 'utf8').split(/;[ \t]*(?:\r?\n|$)/)
    .map(s => s.split('\n').filter(l => !l.trim().startsWith('--')).join('\n').trim()).filter(Boolean);
  await sql.transaction(statements.map(s => sql.query(s)));
  await sql.query('INSERT INTO "_worker_migrations" ("Name") VALUES ($1)', [file]);
  console.log('applied ', file);
}
