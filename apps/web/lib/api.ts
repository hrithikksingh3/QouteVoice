import { ApiError } from "./errors";

// Default "/api/v1" is same-origin: the static host (Render) rewrites /api/* to the Cloudflare
// Worker. For local development set NEXT_PUBLIC_API_URL=http://localhost:8787/api/v1.
const API = (process.env.NEXT_PUBLIC_API_URL || "/api/v1").replace(/\/$/, "");
const CROSS_ORIGIN = /^https?:\/\//.test(API);
const CREDENTIALS: RequestCredentials = CROSS_ORIGIN ? "include" : "same-origin";

/** Resolves server-relative asset URLs (e.g. uploaded logos) against the API origin. */
export const assetUrl = (url?: string | null) => (url && url.startsWith("/") && CROSS_ORIGIN ? new URL(API).origin + url : url || "");
let refreshing: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = fetch(API + "/auth/refresh", {
      method: "POST", credentials: CREDENTIALS, headers: { "X-QuoteVoice-Request": "1" }
    }).then(r => r.ok).catch(() => false).finally(() => { refreshing = null; });
  }
  return refreshing;
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!(typeof FormData !== "undefined" && init.body instanceof FormData) && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  headers.set("X-QuoteVoice-Request", "1");
  const perform = () => fetch(API + path, { ...init, headers, credentials: CREDENTIALS, cache: "no-store" });
  let response: Response;
  try {
    response = await perform();
    if (response.status === 401 && path !== "/auth/login" && path !== "/auth/register" && path !== "/auth/logout") {
      if (await refreshSession()) response = await perform();
    }
  } catch {
    throw new ApiError(503, path);
  }
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/auth/") && typeof window !== "undefined")
      window.dispatchEvent(new Event("quotevoice:session-ended"));
    // Never display a provider response, exception text, URL, or stack trace.
    // Only the machine-readable code is used; the server message is never displayed verbatim.
    const code = await response.json().then((b: { error?: { code?: string } }) => b?.error?.code).catch(() => undefined);
    throw new ApiError(response.status, path, code);
  }
  return response;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await request(path, init);
  return response.status === 204 ? undefined as T : response.json();
}
export async function apiForm<T>(path: string, form: FormData, method = "POST"): Promise<T> {
  const response = await request(path, { method, body: form });
  return response.status === 204 ? undefined as T : response.json();
}
export async function apiFile(path: string, method = "GET"): Promise<Blob> {
  return (await request(path, { method })).blob();
}
export async function apiBlob(path: string): Promise<Blob> {
  return (await request(path, { method: "POST" })).blob();
}
export const money = (value: number, currency = "INR") =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
