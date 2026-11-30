import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

// Mirrors the statement splitting in scripts/migrate.mjs (Neon's HTTP driver runs one statement per query).
const split = (sql: string) => sql.split(/;[ \t]*(?:\r?\n|$)/)
  .map(s => s.split("\n").filter(l => !l.trim().startsWith("--")).join("\n").trim()).filter(Boolean);

it("migration statements apply one by one and are idempotent", async () => {
  const pg = new PGlite();
  const statements = split(readFileSync(new URL("../migrations/0001_schema.sql", import.meta.url), "utf8"));
  expect(statements.length).toBeGreaterThan(30);
  for (let pass = 0; pass < 2; pass++) for (const s of statements) await pg.query(s);
  const tables = (await pg.query<{ table_name: string }>(`SELECT table_name FROM information_schema.tables WHERE table_schema='public'`)).rows.map(r => r.table_name);
  expect(tables).toEqual(expect.arrayContaining(["Users", "Quotations", "QuotationItem", "RateLimits", "EmailDeliveries", "PackageItem"]));
});

it("repairs a database created without column defaults (as the old EF Core migrations did)", async () => {
  const pg = new PGlite();
  const read = (f: string) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), "utf8");
  // Recreate the legacy shape: same tables, no DEFAULT clauses.
  const legacy = read("0001_schema.sql").replace(/\s+DEFAULT\s+('[^']*'|\w+\(\)|\w+)/g, "");
  for (const s of split(legacy)) await pg.query(s);
  // Without 0002 the registration insert fails exactly like production did.
  await expect(pg.query(`INSERT INTO "Users" ("Id","Email","PasswordHash","DisplayName") VALUES (gen_random_uuid(),'a@b.c','h','n')`)).rejects.toThrow(/not-null/);
  for (const s of split(read("0001_schema.sql"))) await pg.query(s); // no-op on existing tables
  for (const s of split(read("0002_column_defaults.sql"))) await pg.query(s);
  await pg.query(`INSERT INTO "Users" ("Id","Email","PasswordHash","DisplayName") VALUES (gen_random_uuid(),'a@b.c','h','n')`);
  await pg.query(`INSERT INTO "Profiles" ("Id","UserId","Name") VALUES (gen_random_uuid(),gen_random_uuid(),'n')`);
  await pg.query(`INSERT INTO "Clients" ("Id","UserId","Name") VALUES (gen_random_uuid(),gen_random_uuid(),'n')`);
  await pg.query(`INSERT INTO "AuditEvents" ("Id","Type") VALUES (gen_random_uuid(),'T')`);
  await pg.query(`INSERT INTO "EmailDeliveries" ("Id","QuotationId","IdempotencyKey","Recipient") VALUES (gen_random_uuid(),gen_random_uuid(),'k','r')`);
});
