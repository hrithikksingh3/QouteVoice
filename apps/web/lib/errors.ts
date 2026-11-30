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

export function safeErrorMessage(status: number, path: string): string {
  if (status === 401 && path === "/auth/login") return "Email or password is incorrect.";
  if (status === 400 && path === "/auth/register")
    return "We couldn't create your account with these details. Check your details or try signing in.";
  if (status === 503 && (path === "/profile/logo" || /\/clients\/[^/]+\/logo$/.test(path)))
    return "Logo uploads are temporarily unavailable. Please try again shortly.";
  return messages[status] || "Something went wrong. Please try again shortly.";
}

export class ApiError extends Error {
  constructor(public status: number, path: string) {
    super(safeErrorMessage(status, path));
    this.name = "ApiError";
  }
}
