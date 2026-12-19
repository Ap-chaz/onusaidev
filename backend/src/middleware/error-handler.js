import { ZodError } from "zod";

import { isAppError } from "../utils/app-error.js";

/**
 * @param {unknown} error
 * @returns {number | undefined}
 */
function statusOf(error) {
  if (typeof error !== "object" || error === null) return undefined;
  return error.status ?? error.statusCode;
}

/**
 * @param {ZodError} error
 * @returns {Record<string, string[]>}
 */
function zodFields(error) {
  /** @type {Record<string, string[]>} */
  const fields = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    (fields[key] ??= []).push(issue.message);
  }
  return fields;
}

/**
 * Single place that turns errors into responses. Unknown errors are logged with the request id
 * and never leak their message, stack or database detail to the caller.
 *
 * @param {import("pino").Logger} logger
 * @returns {import("express").ErrorRequestHandler}
 */
export function createErrorHandler(logger) {
  return (error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error instanceof ZodError) {
      res.status(400).json({
        message: "The request is not valid.",
        code: "VALIDATION_ERROR",
        fields: zodFields(error),
      });
      return;
    }

    if (isAppError(error)) {
      res.status(error.statusCode).json({
        message: error.message,
        code: error.code,
        ...(error.fields ? { fields: error.fields } : {}),
        ...(error.payload ?? {}),
      });
      return;
    }

    const status = statusOf(error);
    if (status === 413) {
      res.status(413).json({
        message: "The request body is too large.",
        code: "PAYLOAD_TOO_LARGE",
      });
      return;
    }
    if (status === 400) {
      res.status(400).json({
        message: "The request body is not valid JSON.",
        code: "INVALID_JSON",
      });
      return;
    }

    logger.error(
      { err: error, requestId: req.id, method: req.method, path: req.originalUrl },
      "Unhandled request error",
    );
    res.status(500).json({
      message: "The service could not complete your request. Please try again.",
      code: "INTERNAL_ERROR",
    });
  };
}
