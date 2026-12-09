/**
 * An error that is safe to show to the caller. Anything else becomes a generic 500 response.
 */
export class AppError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} code
   * @param {string} message
   * @param {Record<string, string[]>} [fields]
   */
  constructor(statusCode, code, message, fields) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.fields = fields;
  }
}

/** @param {unknown} error */
export const isAppError = (error) => error instanceof AppError;

/** @param {string} message @param {string} [code] */
export const badRequest = (message, code = "BAD_REQUEST") => new AppError(400, code, message);

/** @param {string} [message] */
export const unauthorized = (message = "Please sign in to continue.") =>
  new AppError(401, "UNAUTHORIZED", message);

/** @param {string} [message] */
export const forbidden = (message = "You do not have permission to do this.") =>
  new AppError(403, "FORBIDDEN", message);

/** @param {string} [message] */
export const notFound = (message = "This item was not found.") =>
  new AppError(404, "NOT_FOUND", message);

/** @param {string} message */
export const conflict = (message) => new AppError(409, "CONFLICT", message);
