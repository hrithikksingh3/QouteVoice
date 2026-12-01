import type { Db } from "./db";
import type { FileStorage } from "./storage";
import type { EmailService } from "./email";

/** Worker bindings. Secrets are set with `wrangler secret put`, never committed. */
export interface Env {
  DATABASE_URL: string;
  JWT_KEY: string;
  JWT_ISSUER?: string;
  JWT_AUDIENCE?: string;
  ACCESS_TOKEN_MINUTES?: string;
  REFRESH_TOKEN_DAYS?: string;
  /** Comma-separated list of browser origins allowed to call the API (the Render site). */
  ALLOWED_ORIGINS: string;
  /** Public origin of the frontend, used for password-reset / verification links. */
  WEB_ORIGIN: string;
  AUTH_SECURE_COOKIES?: string;
  /** Strict (default, same-origin via Render rewrite) | Lax (same-site custom domains) | None. */
  AUTH_SAME_SITE?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
  RESEND_REPLY_TO?: string;
  /** Cloudflare Turnstile secret key. When set, register / login / forgot-password require a valid challenge token. */
  TURNSTILE_SECRET?: string;
  /** Workers KV namespace holding uploaded logos. */
  FILES?: KVNamespace;
  /** Test seam: replaces infrastructure dependencies. */
  __deps?: Partial<Deps>;
}

export interface Deps {
  db: Db;
  files: FileStorage;
  email: EmailService;
  /** Test seam / override for the Turnstile verification call. */
  verifyHuman?: (token: string, ip: string) => Promise<boolean>;
}
