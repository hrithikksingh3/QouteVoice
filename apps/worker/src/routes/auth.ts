import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { type AppEnv, type Ctx, body, clientIp, jwtSettings, linkOrigin, rateLimit, requireHuman } from "../http";
import { adminEmails, loadSignupConfig, normalizeInvite } from "../appSettings";
import { isDisposableEmail } from "../disposable";
import { HttpError } from "../errors";
import { auditQuery, type Query } from "../db";
import { accountEmail } from "../emailTemplate";
import { hashPassword, randomToken, sha256Hex, signJwt, verifyJwt, verifyPassword } from "../security";
import { loginSchema, recoverySchema, registerSchema, resetSchema, verifySchema } from "../schemas";

export const auth = new Hono<AppEnv>();

const unauthorized = () => new HttpError(401, "UNAUTHORIZED", "Email or password is incorrect.");
const num = (v: string | undefined, fallback: number) => (v && Number(v) > 0 ? Number(v) : fallback);

function cookieOptions(c: Ctx, maxAgeSeconds: number) {
  const sameSite = ({ strict: "Strict", lax: "Lax", none: "None" } as const)[(c.env.AUTH_SAME_SITE ?? "Strict").toLowerCase() as "strict"] ?? "Strict";
  return { httpOnly: true, secure: c.env.AUTH_SECURE_COOKIES !== "false" || (c.env.AUTH_SAME_SITE ?? "").toLowerCase() === "none", sameSite, path: "/api", maxAge: maxAgeSeconds } as const;
}

/** Creates the signed access token + opaque refresh token and the INSERT that records the session. */
async function newSession(c: Ctx, user: { id: string; email: string }) {
  const accessMinutes = num(c.env.ACCESS_TOKEN_MINUTES, 15), refreshDays = num(c.env.REFRESH_TOKEN_DAYS, 14);
  const sid = crypto.randomUUID(), now = Math.floor(Date.now() / 1000);
  const { iss, aud } = jwtSettings(c.env);
  const access = await signJwt({ typ: "access", sub: user.id, email: user.email, sid, iss, aud, iat: now, exp: now + accessMinutes * 60 }, c.env.JWT_KEY);
  const refresh = randomToken(48);
  const query: Query = {
    text: `INSERT INTO "RefreshSessions" ("Id","UserId","TokenHash","ExpiresAt") VALUES ($1,$2,$3, now() + make_interval(days => $4))`,
    params: [sid, user.id, await sha256Hex(refresh), refreshDays],
  };
  const apply = () => {
    setCookie(c, "qv_access", access, cookieOptions(c, accessMinutes * 60));
    setCookie(c, "qv_refresh", refresh, cookieOptions(c, refreshDays * 86400));
  };
  return { query, apply };
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

auth.post("/register", async c => {
  await rateLimit(c, `auth:ip:${clientIp(c)}`, 100);
  const input = await body(c, registerSchema);
  await requireHuman(c, input.turnstileToken);
  const email = normalizeEmail(input.email);
  await rateLimit(c, `auth:email:${await sha256Hex(email)}`, 10);
  const db = c.var.deps.db;
  // Sign-up policy (owner-controlled): open / invite-only / closed, plus an optional account cap.
  const policy = await loadSignupConfig(db, c.env);
  if (policy.effective === "closed") throw new HttpError(403, "SIGNUPS_CLOSED", "Registration is currently closed.");
  if (policy.effective === "full") throw new HttpError(403, "SIGNUPS_FULL", "We have reached our current user limit. Please try again later.");
  if (c.env.ALLOW_DISPOSABLE_EMAIL !== "true" && isDisposableEmail(email)) throw new HttpError(400, "DISPOSABLE_EMAIL", "Please use a permanent email address.");
  if ((await db.query(`SELECT 1 FROM "Users" WHERE "Email"=$1`, [email])).length)
    throw new HttpError(409, "EMAIL_IN_USE", "An account with this email already exists. Sign in, or use Forgot password if you have not set a password yet.");
  let inviteId: string | undefined;
  if (policy.effective === "invite") {
    // Atomic claim: two people can never use the last seat of a one-time code.
    const [claimed] = input.inviteCode ? await db.query<{ Id: string }>(
      `UPDATE "Invites" SET "Uses"="Uses"+1 WHERE "CodeHash"=$1 AND "Uses"<"MaxUses" AND ("ExpiresAt" IS NULL OR "ExpiresAt">now()) RETURNING "Id"`,
      [await sha256Hex(normalizeInvite(input.inviteCode))]) : [];
    if (!claimed) throw new HttpError(403, "INVITE_INVALID", "That invitation code is not valid or has already been used.");
    inviteId = claimed.Id;
  }
  const id = crypto.randomUUID();
  const session = await newSession(c, { id, email });
  try {
    await db.batch([
      { text: `INSERT INTO "Users" ("Id","Email","PasswordHash","DisplayName") VALUES ($1,$2,$3,$4)`, params: [id, email, await hashPassword(input.password), input.displayName] },
      { text: `INSERT INTO "Profiles" ("Id","UserId","Name") VALUES ($1,$2,$3)`, params: [crypto.randomUUID(), id, input.displayName] },
      auditQuery(id, "USER_REGISTERED"),
      session.query,
    ]);
  } catch (error) {
    if (inviteId) await db.query(`UPDATE "Invites" SET "Uses"=GREATEST("Uses"-1,0) WHERE "Id"=$1`, [inviteId]).catch(() => undefined); // give the seat back
    // Only a unique-constraint violation means "email already registered". Anything else is a
    // real fault and must not be disguised as one.
    const e = error as { code?: string; message?: string };
    if (e.code === "23505") throw new HttpError(409, "EMAIL_IN_USE", "An account with this email already exists. Sign in, or use Forgot password if you have not set a password yet.");
    console.warn(`Registration insert failed. code=${e.code ?? "n/a"} msg=${String(e.message).replace(/postgres(ql)?:\/\/\S+/gi, "<url>").slice(0, 200)}`);
    throw error;
  }
  session.apply();
  return c.json({ success: true }, 201);
});

// Hash used to equalise timing when the account does not exist.
const DUMMY_HASH = "v2$AAAAAAAAAAAAAAAAAAAAAA$0000000000000000000000000000000000000000000000000000000000000000";

auth.post("/login", async c => {
  await rateLimit(c, `auth:ip:${clientIp(c)}`, 100);
  const input = await body(c, loginSchema);
  await requireHuman(c, input.turnstileToken);
  const email = normalizeEmail(input.email);
  await rateLimit(c, `auth:email:${await sha256Hex(email)}`, 10);
  const db = c.var.deps.db;
  const [user] = await db.query<{ Id: string; Email: string; PasswordHash: string; Locked: boolean; Disabled: boolean }>(
    `SELECT "Id","Email","PasswordHash", ("LockedUntil" IS NOT NULL AND "LockedUntil">now()) AS "Locked", ("DisabledAt" IS NOT NULL) AS "Disabled" FROM "Users" WHERE "Email"=$1`, [email]);
  if (!user) { await verifyPassword(input.password, DUMMY_HASH); throw unauthorized(); }
  if (user.Locked) throw unauthorized();
  if (user.Disabled) { await db.query(`INSERT INTO "AuditEvents" ("Id","UserId","Type") VALUES ($1,$2,'LOGIN_BLOCKED')`, [crypto.randomUUID(), user.Id]); throw unauthorized(); }
  if (!(await verifyPassword(input.password, user.PasswordHash))) {
    await db.batch([
      { text: `UPDATE "Users" SET "FailedLoginCount"="FailedLoginCount"+1,
               "LockedUntil"=CASE WHEN "FailedLoginCount"+1>=8 THEN now()+interval '15 minutes' ELSE "LockedUntil" END WHERE "Id"=$1`, params: [user.Id] },
      auditQuery(user.Id, "LOGIN_FAILED"),
    ]);
    throw unauthorized();
  }
  const session = await newSession(c, { id: user.Id, email: user.Email });
  await db.batch([
    { text: `UPDATE "Users" SET "FailedLoginCount"=0,"LockedUntil"=NULL,"LastLoginAt"=now() WHERE "Id"=$1`, params: [user.Id] },
    auditQuery(user.Id, "LOGIN_SUCCESS"), session.query,
  ]);
  session.apply();
  return c.json({ success: true });
});

auth.post("/refresh", async c => {
  await rateLimit(c, `auth:ip:${clientIp(c)}`, 100);
  const token = getCookie(c, "qv_refresh");
  if (!token) throw new HttpError(401, "UNAUTHORIZED", "Please sign in to continue.");
  const db = c.var.deps.db;
  // Atomic claim: a refresh token can be exchanged exactly once (rotation).
  const [claimed] = await db.query<{ UserId: string }>(
    `UPDATE "RefreshSessions" SET "RevokedAt"=now() WHERE "TokenHash"=$1 AND "RevokedAt" IS NULL AND "ExpiresAt">now() RETURNING "UserId"`,
    [await sha256Hex(token)]);
  if (!claimed) throw new HttpError(401, "UNAUTHORIZED", "Please sign in to continue.");
  const [user] = await db.query<{ Id: string; Email: string }>(`SELECT "Id","Email" FROM "Users" WHERE "Id"=$1 AND "DisabledAt" IS NULL`, [claimed.UserId]);
  if (!user) throw new HttpError(401, "UNAUTHORIZED", "Please sign in to continue.");
  const session = await newSession(c, { id: user.Id, email: user.Email });
  await db.query(session.query.text, session.query.params);
  session.apply();
  return c.json({ success: true });
});

auth.post("/logout", async c => {
  const token = getCookie(c, "qv_refresh");
  try {
    if (token) await c.var.deps.db.query(`UPDATE "RefreshSessions" SET "RevokedAt"=now() WHERE "TokenHash"=$1 AND "RevokedAt" IS NULL`, [await sha256Hex(token)]);
  } finally {
    deleteCookie(c, "qv_access", { path: "/api" });
    deleteCookie(c, "qv_refresh", { path: "/api" });
  }
  return c.body(null, 204);
});

auth.get("/me", async c => {
  const [me] = await c.var.deps.db.query<{ id: string; displayName: string; email: string; emailVerified: boolean }>(
    `SELECT "Id" AS id, "DisplayName" AS "displayName", "Email" AS email, "EmailVerified" AS "emailVerified" FROM "Users" WHERE "Id"=$1`, [c.var.userId]);
  if (!me) throw new HttpError(401, "UNAUTHORIZED", "Please sign in to continue.");
  return c.json({ ...me, isAdmin: me.emailVerified && adminEmails(c.env).includes(me.email.toLowerCase()) });
});

/** Public: lets the sign-up form show an invitation-code box, or a "closed" message, before the user types anything. */
auth.get("/signup-config", async c => {
  const policy = await loadSignupConfig(c.var.deps.db, c.env);
  return c.json({ mode: policy.effective });
});

// ---- Account recovery: signed, expiring tokens bound to the current password hash ----

const fingerprint = async (passwordHash: string) => (await sha256Hex(passwordHash)).slice(0, 32);

async function sendLink(c: Ctx, user: { Id: string; Email: string; PasswordHash: string }, purpose: "password-reset" | "email-verification", page: string, subject: string) {
  const { iss, aud } = jwtSettings(c.env);
  const now = Math.floor(Date.now() / 1000);
  const token = await signJwt({ typ: purpose, sub: user.Id, fp: await fingerprint(user.PasswordHash), iss, aud, iat: now, exp: now + 1800 }, c.env.JWT_KEY);
  // The fragment keeps the token out of request URLs, proxy logs and Referer headers.
  const link = `${linkOrigin(c)}/${page}/#token=${encodeURIComponent(token)}&email=${encodeURIComponent(user.Email)}`;
  try {
    const mail = accountEmail(purpose === "password-reset" ? "reset" : "verify", link);
    await c.var.deps.email.send(user.Email, subject, mail.text, [], crypto.randomUUID(), mail.html);
  } catch (error) { console.warn(`Account email delivery failed: ${String((error as Error)?.message).slice(0, 120)}`); }
}

async function readTicket(c: Ctx, token: string, purpose: string) {
  const { iss, aud } = jwtSettings(c.env);
  const claims = await verifyJwt(token, c.env.JWT_KEY, { iss, aud });
  if (!claims || claims.typ !== purpose || typeof claims.sub !== "string") return null;
  const [user] = await c.var.deps.db.query<{ Id: string; Email: string; PasswordHash: string }>(
    `SELECT "Id","Email","PasswordHash" FROM "Users" WHERE "Id"=$1::uuid`, [claims.sub]);
  return user && (await fingerprint(user.PasswordHash)) === claims.fp ? user : null;
}

auth.post("/forgot-password", async c => {
  await rateLimit(c, `auth:ip:${clientIp(c)}`, 100);
  const input = await body(c, recoverySchema);
  await requireHuman(c, input.turnstileToken);
  const email = normalizeEmail(input.email);
  await rateLimit(c, `auth:email:${await sha256Hex(email)}`, 5);
  const [user] = await c.var.deps.db.query<{ Id: string; Email: string; PasswordHash: string }>(
    `SELECT "Id","Email","PasswordHash" FROM "Users" WHERE "Email"=$1`, [email]);
  if (user) await sendLink(c, user, "password-reset", "reset-password", "Reset your QuoteVoice password");
  return c.json({ success: true }); // identical whether or not the account exists
});

auth.post("/reset-password", async c => {
  await rateLimit(c, `auth:ip:${clientIp(c)}`, 100);
  const input = await body(c, resetSchema);
  const user = await readTicket(c, input.token, "password-reset");
  if (!user) throw new HttpError(400, "VALIDATION_ERROR", "This link is invalid or expired.");
  await c.var.deps.db.batch([
    // Following the e-mailed link proves the person controls the inbox, so the address counts as verified.
    { text: `UPDATE "Users" SET "PasswordHash"=$2,"FailedLoginCount"=0,"LockedUntil"=NULL,"EmailVerified"=true WHERE "Id"=$1`, params: [user.Id, await hashPassword(input.password)] },
    { text: `UPDATE "RefreshSessions" SET "RevokedAt"=now() WHERE "UserId"=$1 AND "RevokedAt" IS NULL`, params: [user.Id] },
    auditQuery(user.Id, "PASSWORD_RESET"),
  ]);
  return c.json({ success: true });
});

auth.post("/request-verification", async c => {
  await rateLimit(c, `verify:${c.var.userId}`, 3);
  const [user] = await c.var.deps.db.query<{ Id: string; Email: string; PasswordHash: string; EmailVerified: boolean }>(
    `SELECT "Id","Email","PasswordHash","EmailVerified" FROM "Users" WHERE "Id"=$1`, [c.var.userId]);
  if (user && !user.EmailVerified) await sendLink(c, user, "email-verification", "verify-email", "Verify your QuoteVoice email");
  return c.json({ success: true });
});

auth.post("/verify-email", async c => {
  await rateLimit(c, `auth:ip:${clientIp(c)}`, 100);
  const input = await body(c, verifySchema);
  const user = await readTicket(c, input.token, "email-verification");
  if (!user) throw new HttpError(400, "VALIDATION_ERROR", "This link is invalid or expired.");
  await c.var.deps.db.batch([
    { text: `UPDATE "Users" SET "EmailVerified"=true WHERE "Id"=$1`, params: [user.Id] },
    auditQuery(user.Id, "EMAIL_VERIFIED"),
  ]);
  return c.json({ success: true });
});
