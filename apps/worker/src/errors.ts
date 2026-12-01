export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: Record<string, number | string>) { super(message); }
}
export const notFound = () => new HttpError(404, "NOT_FOUND", "The requested item could not be found.");
export const conflict = (message = "We couldn't save this change. Refresh and try again.") => new HttpError(409, "CONFLICT", message);
export const validation = (message = "Please check the information you entered.") => new HttpError(400, "VALIDATION_ERROR", message);
