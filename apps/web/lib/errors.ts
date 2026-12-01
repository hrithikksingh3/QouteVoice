const messages: Record<number, string> = {
  400: "Please check your details and try again.",
  401: "Please sign in to continue.",
  403: "This request couldn't be verified. Refresh the page and try again.",
  404: "We couldn't find that item.",
  409: "This information has changed. Refresh and try again.",
  413: "This file is too large. Choose a smaller file.",
  429: "Too many attempts. Please wait a minute and try again.",
  503: "We're having trouble connecting. Please try again shortly."
};

export type ErrorDetails = Record<string, number | string> | undefined;

/** Friendly sentences for the machine-readable codes the API returns. The server's own text is never shown verbatim. */
export function safeErrorMessage(status: number, path: string, code?: string, details?: ErrorDetails): string {
  switch (code) {
    case "WRONG_PASSWORD": return "That password is not correct.";
    case "CAPTCHA_REQUIRED": case "CAPTCHA_FAILED": return "Please complete the security check and try again.";
    case "EMAIL_IN_USE": return "An account with this email already exists. Sign in instead, or use “Forgot your password?” if you have not set a password yet.";
    case "RATE_LIMITED": return messages[429];
    case "SIGNUPS_CLOSED": return "Registration is currently closed. Please check back later.";
    case "SIGNUPS_FULL": return "We have reached our current user limit. Please try again later.";
    case "INVITE_INVALID": return "That invitation code is not valid or has already been used.";
    case "DISPOSABLE_EMAIL": return "Please use a permanent email address (temporary mailboxes are not accepted).";
    case "EMAIL_NOT_VERIFIED": return "Please verify your email address before sending quotations. You can request a new link in Settings → Account & security.";
    case "QUOTA_EXCEEDED": return `You have reached the limit of ${details?.limit ?? "your plan"} ${details?.resource === "services" ? "services" : String(details?.resource ?? "items").replace(/([A-Z])/g, " $1").toLowerCase()}. Delete some you no longer need to add more.`;
    case "CLIENT_HAS_QUOTATIONS": return `This client has ${details?.quotations ?? "some"} quotation(s). Confirm to delete the client and those quotations.`;
    case "SERVICE_IN_USE": return `This service is used in ${details?.packages ?? "some"} package(s). Confirm to delete it and remove it from them.`;
  }
  if (status === 401 && path === "/auth/login") return "Email or password is incorrect.";
  if (status === 400 && path === "/auth/register") return "Please check your name and email address, and use a password of at least 12 characters.";
  if (status === 503 && (path === "/profile/logo" || /\/clients\/[^/]+\/logo$/.test(path)))
    return "Logo uploads are temporarily unavailable. Please try again shortly.";
  return messages[status] || "Something went wrong. Please try again shortly.";
}

export class ApiError extends Error {
  constructor(public status: number, path: string, public code?: string, public details?: ErrorDetails) {
    super(safeErrorMessage(status, path, code, details));
    this.name = "ApiError";
  }
}
