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
