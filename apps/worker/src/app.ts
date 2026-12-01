import { Hono } from "hono";
import { cors } from "hono/cors";
import { type AppEnv, allowedOrigins, requireAuth } from "./http";
import { HttpError } from "./errors";
import { neonDb } from "./db";
import { ensureSchema } from "./schema";
import { KvFileStorage } from "./storage";
import { ResendEmailService } from "./email";
import { auth } from "./routes/auth";
import { catalog } from "./routes/catalog";
import { quotations } from "./routes/quotations";
import { dashboard } from "./routes/dashboard";
import { account } from "./routes/account";
import { admin } from "./routes/admin";

const MAX_BODY_BYTES = 2 * 1024 * 1024;
/**
 * Deny by default: every /api/v1 route requires a session EXCEPT these. A new route that is
 * forgotten here is protected, not exposed (tests enumerate all routes to prove it).
 */
export const PUBLIC_ROUTES = [
  /^\/api\/v1\/auth\/(register|login|refresh|logout|forgot-password|reset-password|verify-email|signup-config)$/,
  /^\/api\/v1\/files\/[0-9a-f]{32}$/,
  /^\/api\/v1\/health$/,
];

export function createApp() {
  const app = new Hono<AppEnv>({ strict: false }); // tolerate trailing slashes (/clients/?page=1)

  app.use("*", async (c, next) => {
    c.set("requestId", c.req.header("cf-ray") ?? crypto.randomUUID());
    if (!c.env.JWT_KEY || new TextEncoder().encode(c.env.JWT_KEY).length < 32) {
      console.error("Misconfigured: JWT_KEY must be at least 32 bytes.");
      return c.json({ success: false, error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again shortly." }, requestId: c.var.requestId }, 500);
    }
    c.set("deps", {
      db: c.env.__deps?.db ?? neonDb(c.env.DATABASE_URL),
      files: c.env.__deps?.files ?? new KvFileStorage(c.env.FILES),
      email: c.env.__deps?.email ?? new ResendEmailService(c.env),
      verifyHuman: c.env.__deps?.verifyHuman,
    });
    if (c.req.path !== "/health/live") await ensureSchema(c.var.deps.db, c.env.__deps?.db ?? c.env.DATABASE_URL);
    c.header("X-Content-Type-Options", "nosniff");
    c.header("X-Frame-Options", "DENY");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("Cross-Origin-Resource-Policy", "same-site");
    c.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    c.header("Cache-Control", "no-store");
    c.header("X-Request-Id", c.var.requestId);
    if (Number(c.req.header("content-length") ?? 0) > MAX_BODY_BYTES)
      throw new HttpError(413, "TOO_LARGE", "This file is too large. Choose a smaller file.");
    await next();
  });

  app.use("/api/*", (c, next) => cors({
    origin: origin => (allowedOrigins(c.env).includes(origin) ? origin : null),
    credentials: true, allowHeaders: ["Content-Type", "X-QuoteVoice-Request"], allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"], maxAge: 600,
  })(c, next));

  // CSRF defence for cookie-authenticated writes: custom header + allow-listed Origin.
  app.use("/api/*", async (c, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
      const origin = c.req.header("origin");
      if (c.req.header("x-quotevoice-request") !== "1" || (origin && !allowedOrigins(c.env).includes(origin.replace(/\/$/, ""))))
        throw new HttpError(403, "FORBIDDEN", "This request could not be verified.");
    }
    await next();
  });

  app.use("/api/v1/*", (c, next) => (PUBLIC_ROUTES.some(r => r.test(c.req.path.replace(/\/$/, ""))) ? next() : requireAuth(c, next)));

  app.get("/health/live", c => c.json({ status: "ok" }));
  app.get("/health/ready", async c => {
    try { await c.var.deps.db.query("SELECT 1"); return c.json({ status: "ok" }); }
    catch (error) {
      // Type and driver code only: messages can echo connection details.
      console.warn(`Readiness check failed. type=${(error as Error)?.constructor?.name} code=${(error as { code?: string })?.code ?? "n/a"}`);
      return c.json({ status: "unavailable" }, 503);
    }
  });
  app.get("/api/v1/health", c => c.json({ status: "ok" }));

  app.route("/api/v1/auth", auth);
  app.route("/api/v1/dashboard", dashboard);
  app.route("/api/v1/account", account);
  app.route("/api/v1/admin", admin);
  app.route("/api/v1/quotations", quotations);
  app.route("/api/v1", catalog);

  // Public, unguessable logo URLs (embedded in generated documents and the UI).
  app.get("/api/v1/files/:id", async c => {
    const file = await c.var.deps.files.read(c.req.param("id"));
    if (!file) throw new HttpError(404, "NOT_FOUND", "The requested item could not be found.");
    return new Response(file.bytes as unknown as BodyInit, { headers: {
      "Content-Type": file.contentType, "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cross-Origin-Resource-Policy": "cross-origin",
    } });
  });

  app.notFound(c => c.json({ success: false, error: { code: "NOT_FOUND", message: "The requested item could not be found." }, requestId: c.var.requestId }, 404));
  app.onError((error, c) => {
    const known = error instanceof HttpError;
    // Never log messages: providers and drivers can echo SQL, credentials or submitted values.
    if (!known || error.status >= 500) console.warn(`Request failed. requestId=${c.var.requestId} type=${error.constructor.name}`);
    const status = (known ? error.status : 500) as 400;
    return c.json({ success: false, error: known
      ? { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) }
      : { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again shortly." }, requestId: c.var.requestId }, status);
  });
  return app;
}
