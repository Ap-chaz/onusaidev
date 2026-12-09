import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

import { isAppError } from "../lib/app-error.js";
import type { Logger } from "pino";

type BodyParserError = {
  status?: number;
  statusCode?: number;
  type?: string;
};

function statusOf(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const candidate = error as BodyParserError;
  return candidate.status ?? candidate.statusCode;
}

function zodFields(error: ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    (fields[key] ??= []).push(issue.message);
  }
  return fields;
}

/**
 * Single place that turns errors into responses. Unknown errors are logged with the request id
 * and never leak their message, stack or database detail to the caller.
 */
export function createErrorHandler(logger: Logger) {
  return (error: unknown, req: Request, res: Response, next: NextFunction): void => {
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
