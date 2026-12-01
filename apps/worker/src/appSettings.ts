import type { Db } from "./db";
import type { Env } from "./env";

export const SIGNUP_MODES = ["open", "invite", "closed"] as const;
export type SignupMode = (typeof SIGNUP_MODES)[number];
export type EffectiveSignup = SignupMode | "full";

export interface SignupConfig { mode: SignupMode; maxUsers: number; users: number; effective: EffectiveSignup }

const asMode = (value: unknown): SignupMode => (SIGNUP_MODES as readonly string[]).includes(String(value)) ? (value as SignupMode) : "open";

/**
 * Signup policy the owner can change at runtime from the admin page (stored in the database).
 * Until it is changed, the SIGNUP_MODE and MAX_USERS environment variables (default: open, unlimited) apply.
 */
export async function loadSignupConfig(db: Db, env: Env): Promise<SignupConfig> {
  const [row] = await db.query<{ mode: string | null; max: string | null; users: number }>(
    `SELECT (SELECT "Value" FROM "AppSettings" WHERE "Key"='signupMode') AS mode,
            (SELECT "Value" FROM "AppSettings" WHERE "Key"='maxUsers') AS max,
            (SELECT count(*)::int FROM "Users") AS users`);
  const mode = asMode(row?.mode ?? env.SIGNUP_MODE);
  const maxUsers = Math.max(0, Math.floor(Number(row?.max ?? env.MAX_USERS ?? 0)) || 0);
  const users = row?.users ?? 0;
  const effective: EffectiveSignup = mode === "closed" ? "closed" : maxUsers > 0 && users >= maxUsers ? "full" : mode;
  return { mode, maxUsers, users, effective };
}

export async function saveSignupConfig(db: Db, mode: SignupMode, maxUsers: number): Promise<void> {
  await db.batch([
    { text: `INSERT INTO "AppSettings" ("Key","Value") VALUES ('signupMode',$1) ON CONFLICT ("Key") DO UPDATE SET "Value"=EXCLUDED."Value","UpdatedAt"=now()`, params: [mode] },
    { text: `INSERT INTO "AppSettings" ("Key","Value") VALUES ('maxUsers',$1) ON CONFLICT ("Key") DO UPDATE SET "Value"=EXCLUDED."Value","UpdatedAt"=now()`, params: [String(maxUsers)] },
  ]);
}

export const adminEmails = (env: Env): string[] => (env.ADMIN_EMAILS ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);

export const normalizeInvite = (code: string) => code.trim().toUpperCase();
