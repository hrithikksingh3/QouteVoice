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

export function safeErrorMessage(status: number, path: string, code?: string): string {
  if (code === "WRONG_PASSWORD") return "That password is not correct.";
  if (code === "CAPTCHA_REQUIRED" || code === "CAPTCHA_FAILED") return "Please complete the security check and try again.";
  if (code === "EMAIL_IN_USE") return "An account with this email already exists. Sign in instead, or use \u201CForgot your password?\u201D if you have not set a password yet.";
  if (code === "RATE_LIMITED") return messages[429];
  if (status === 401 && path === "/auth/login") return "Email or password is incorrect.";
  if (status === 400 && path === "/auth/register")
    return "Please check your name and email address, and use a password of at least 12 characters.";
  if (status === 503 && (path === "/profile/logo" || /\/clients\/[^/]+\/logo$/.test(path)))
    return "Logo uploads are temporarily unavailable. Please try again shortly.";
  return messages[status] || "Something went wrong. Please try again shortly.";
}

export class ApiError extends Error {
  constructor(public status: number, path: string, public code?: string) {
    super(safeErrorMessage(status, path, code));
    this.name = "ApiError";
  }
}
