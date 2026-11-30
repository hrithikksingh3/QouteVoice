import { neon } from "@neondatabase/serverless";

export interface Query { text: string; params?: unknown[] }

/**
 * Minimal database port. `batch` runs every query atomically in one transaction and one
 * network round trip, which is how multi-statement writes are made on the HTTP driver.
 */
export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  batch(queries: Query[]): Promise<Record<string, unknown>[][]>;
}

export function neonDb(connectionString: string): Db {
  const sql = neon(connectionString);
  return {
    query: async <T>(text: string, params: unknown[] = []) => (await sql.query(text, params)) as T[],
    batch: async (queries) =>
      (await sql.transaction(queries.map(q => sql.query(q.text, q.params ?? [])))) as Record<string, unknown>[][],
  };
}

/** Builds a multi-row INSERT. Returns null when there is nothing to insert. */
export function insertMany(table: string, columns: string[], rows: unknown[][]): Query | null {
  if (!rows.length) return null;
  const params: unknown[] = [];
  const values = rows.map(row => "(" + row.map(value => { params.push(value); return "$" + params.length; }).join(",") + ")");
  return { text: `INSERT INTO "${table}" (${columns.map(c => `"${c}"`).join(",")}) VALUES ${values.join(",")}`, params };
}

export const compact = (queries: (Query | null)[]): Query[] => queries.filter((q): q is Query => q !== null);

const NUMERIC_KEYS = new Set(["defaultRate", "customPrice", "discountAmount", "unitRate", "taxRate", "adjustmentAmount", "individualValue", "finalPrice"]);

/** PascalCase JSON documents from Postgres (`to_jsonb`) -> the camelCase API contract. */
export function camelDeep(value: unknown): any {
  if (Array.isArray(value)) return value.map(camelDeep);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      const name = key.charAt(0).toLowerCase() + key.slice(1);
      out[name] = NUMERIC_KEYS.has(name) && v !== null ? Number(v) : camelDeep(v);
    }
    return out;
  }
  return value;
}

export const STATUS_NAMES = ["Draft", "Generated", "Sent", "Viewed", "Accepted", "Rejected", "Expired", "Cancelled"] as const;
export type StatusName = (typeof STATUS_NAMES)[number];

export function withStatusName<T extends { status?: unknown }>(doc: T): T {
  if (typeof doc.status === "number") (doc as any).status = STATUS_NAMES[doc.status] ?? "Draft";
  return doc;
}

export const auditQuery = (userId: string | null, type: string, entityType?: string, entityId?: string): Query => ({
  text: `INSERT INTO "AuditEvents" ("Id","UserId","Type","EntityType","EntityId") VALUES ($1,$2,$3,$4,$5)`,
  params: [crypto.randomUUID(), userId, type, entityType ?? null, entityId ?? null],
});
