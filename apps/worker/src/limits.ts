import type { Ctx } from "./http";
import { HttpError } from "./errors";

/**
 * Per-account quotas keep one user (or a bot that slipped through) from filling the free database.
 * Defaults are generous for a real freelancer; each can be raised with an environment variable
 * (e.g. QUOTA_QUOTATIONS=10000) in wrangler.toml.
 */
export type QuotaKey = "clients" | "services" | "packages" | "quotations" | "platforms" | "socialProfiles";
const DEFAULTS: Record<QuotaKey, number> = { clients: 500, services: 300, packages: 100, quotations: 3000, platforms: 50, socialProfiles: 30 };
const ENV: Record<QuotaKey, string> = { clients: "QUOTA_CLIENTS", services: "QUOTA_SERVICES", packages: "QUOTA_PACKAGES", quotations: "QUOTA_QUOTATIONS", platforms: "QUOTA_PLATFORMS", socialProfiles: "QUOTA_SOCIAL_PROFILES" };
const TABLES: Record<QuotaKey, string> = { clients: "Clients", services: "Deliverables", packages: "Packages", quotations: "Quotations", platforms: "SocialPlatforms", socialProfiles: "SocialProfiles" };
const LABELS: Record<QuotaKey, string> = { clients: "clients", services: "services", packages: "packages", quotations: "quotations", platforms: "custom platforms", socialProfiles: "social profiles" };

export const quotaLimit = (env: Record<string, unknown>, key: QuotaKey): number => {
  const raw = Number(env[ENV[key]]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULTS[key];
};

/** Throws 403 QUOTA_EXCEEDED when adding `adding` more rows would pass the account's limit. */
export async function enforceQuota(c: Ctx, key: QuotaKey, adding = 1): Promise<void> {
  const limit = quotaLimit(c.env as unknown as Record<string, unknown>, key);
  const [row] = await c.var.deps.db.query<{ n: number }>(`SELECT count(*)::int AS n FROM "${TABLES[key]}" WHERE "UserId"=$1 AND "DeletedAt" IS NULL`, [c.var.userId]);
  if ((row?.n ?? 0) + adding > limit)
    throw new HttpError(403, "QUOTA_EXCEEDED", `You have reached the limit of ${limit} ${LABELS[key]}. Delete some you no longer need to add more.`, { limit, resource: key });
}
