import { AppError } from "../utils/app-error.js";
import { safeEqual } from "../utils/crypto.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Double-submit CSRF plus an Origin allowlist.
 *
 * - The browser gets a random token in a readable cookie from GET /api/auth/csrf.
 * - Every unsafe request must echo it in X-CSRF-Token.
 * - A present Origin (all browsers send it on POST) must be on the allowlist.
 *
 * @param {import("../config/env.js").AppConfig} config
 * @returns {import("express").RequestHandler}
 */
export function csrfProtection(config) {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method) || req.path === "/api/billing/intasend/webhook") {
      next();
      return;
    }

    const origin = req.get("origin");
    if (origin && !config.corsOrigins.includes(origin)) {
      next(new AppError(403, "CSRF_FAILED", "The request origin is not allowed."));
      return;
    }

    const cookieToken = req.cookies?.[config.csrfCookieName];
    const headerToken = req.get("x-csrf-token");
    if (
      typeof cookieToken !== "string" ||
      typeof headerToken !== "string" ||
      !safeEqual(cookieToken, headerToken)
    ) {
      next(new AppError(403, "CSRF_FAILED", "The security token is missing or not valid."));
      return;
    }

    next();
  };
}
