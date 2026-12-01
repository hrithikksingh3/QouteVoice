import type { Context, MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import type { Deps, Env } from "./env";
import { HttpError } from "./errors";
import { verifyJwt } from "./security";
import type { ZodType } from "zod";

export type AppEnv = { Bindings: Env; Variables: { deps: Deps; userId: string; sessionId: string; requestId: string } };
export type Ctx = Context<AppEnv>;

export const allowedOrigins = (env: Env): string[] =>
  (env.ALLOWED_ORIGINS ?? "").split(",").map(s => s.trim().replace(/\/$/, "")).filter(Boolean);

export const jwtSettings = (env: Env) => ({
  iss: env.JWT_ISSUER || "QuoteVoice", aud: env.JWT_AUDIENCE || "QuoteVoice.Web",
});

export async function body<T>(c: Ctx, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try { json = await c.req.json(); } catch { throw new HttpError(400, "VALIDATION_ERROR", "Please check the information you entered."); }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new HttpError(400, "VALIDATION_ERROR", "Please check the information you entered.");
  return parsed.data;
}

export function uuidParam(c: Ctx, name = "id"): string {
  const value = c.req.param(name) ?? "";
  if (!/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(value))
    throw new HttpError(404, "NOT_FOUND", "The requested item could not be found.");
  return value.toLowerCase();
}

/** Best-effort per-user limiter. Counters live in the isolate's memory (zero CPU/DB cost on the free plan). */
const userWindows = new Map<string, { window: number; count: number }>();
export const USER_LIMIT_PER_MINUTE = 240;
function limitUser(userId: string) {
  const window = Math.floor(Date.now() / 60_000);
  const entry = userWindows.get(userId);
  if (!entry || entry.window !== window) {
    if (userWindows.size > 5000) userWindows.clear();
    userWindows.set(userId, { window, count: 1 });
  } else if (++entry.count > USER_LIMIT_PER_MINUTE) {
    throw new HttpError(429, "RATE_LIMITED", "Too many requests. Please wait a minute and try again.");
  }
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const unauthorized = new HttpError(401, "UNAUTHORIZED", "Please sign in to continue.");
  const token = getCookie(c, "qv_access");
  if (!token) throw unauthorized;
  const { iss, aud } = jwtSettings(c.env);
  const claims = await verifyJwt(token, c.env.JWT_KEY, { iss, aud });
  if (!claims || claims.typ !== "access" || typeof claims.sub !== "string" || typeof claims.sid !== "string") throw unauthorized;
  // Sessions are revocable: logout and password reset take effect immediately.
  const rows = await c.var.deps.db.query(
    `SELECT 1 FROM "RefreshSessions" s JOIN "Users" u ON u."Id"=s."UserId"
     WHERE s."Id"=$1::uuid AND s."UserId"=$2::uuid AND s."RevokedAt" IS NULL AND s."ExpiresAt">now() AND u."DisabledAt" IS NULL`,
    [claims.sid, claims.sub]);
  if (!rows.length) throw unauthorized;
  limitUser(claims.sub);
  c.set("userId", claims.sub);
  c.set("sessionId", claims.sid);
  await next();
};

/** Fixed-window limiter stored in Postgres so it holds across Worker isolates. */
export async function rateLimit(c: Ctx, key: string, max: number, windowSeconds = 60): Promise<void> {
  const window = Math.floor(Date.now() / 1000 / windowSeconds);
  const rows = await c.var.deps.db.query<{ Count: number }>(
    `INSERT INTO "RateLimits" ("Key","Window","Count") VALUES ($1,$2,1)
     ON CONFLICT ("Key","Window") DO UPDATE SET "Count"="RateLimits"."Count"+1 RETURNING "Count"`, [key, window]);
  if (Math.random() < 0.02)
    await c.var.deps.db.query(`DELETE FROM "RateLimits" WHERE "Window"<$1`, [window - 5]).catch(() => undefined);
  if ((rows[0]?.Count ?? 0) > max) throw new HttpError(429, "RATE_LIMITED", "Too many attempts. Please wait a minute and try again.");
}

export const clientIp = (c: Ctx) => c.req.header("cf-connecting-ip") ?? "unknown";

export function pageParams(c: Ctx) {
  const page = Math.min(100_000, Math.max(1, parseInt(c.req.query("page") ?? "1", 10) || 1));
  const pageSize = Math.min(100, Math.max(1, parseInt(c.req.query("pageSize") ?? "20", 10) || 20));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

/** Escapes LIKE wildcards so a search term is treated literally. */
export const likePattern = (term: string) => "%" + term.replace(/[\\%_]/g, m => "\\" + m) + "%";

/**
 * Optional bot protection (Cloudflare Turnstile, free). Off until TURNSTILE_SECRET is configured,
 * so the app works out of the box; once on, a challenge token is mandatory on the abuse-prone routes.
 */
export async function requireHuman(c: Ctx, token?: string): Promise<void> {
  const secret = c.env.TURNSTILE_SECRET;
  if (!secret) return;
  if (!token) throw new HttpError(400, "CAPTCHA_REQUIRED", "Please complete the security check.");
  const ip = clientIp(c);
  let ok = false;
  try {
    if (c.var.deps.verifyHuman) ok = await c.var.deps.verifyHuman(token, ip);
    else {
      const form = new URLSearchParams({ secret, response: token, remoteip: ip });
      const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form, signal: AbortSignal.timeout(8000) });
      ok = ((await response.json()) as { success?: boolean }).success === true;
    }
  } catch { ok = false; } // fail closed: if the check cannot be completed, the request is refused
  if (!ok) throw new HttpError(400, "CAPTCHA_FAILED", "The security check failed. Please try again.");
}

/** Origin used in e-mailed links: the site the user is actually on (if allow-listed), so custom domains just work. */
export function linkOrigin(c: Ctx): string {
  const origin = (c.req.header("origin") ?? "").replace(/\/$/, "");
  return origin && allowedOrigins(c.env).includes(origin) ? origin : (c.env.WEB_ORIGIN || "").replace(/\/$/, "");
}
