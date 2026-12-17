import { AppError } from "../utils/app-error.js";

/**
 * In-memory fixed-window limiter for the login endpoint.
 * One process only; a multi-instance deployment needs a shared store (Phase 7).
 *
 * @param {{ windowMs: number, max: number, now?: () => number }} options
 */
export function createRateLimiter({ windowMs, max, now = () => Date.now() }) {
  /** @type {Map<string, { count: number, resetAt: number }>} */
  const buckets = new Map();

  return {
    /**
     * Register an attempt and throw 429 when the bucket is full.
     *
     * @param {string} key
     * @returns {void}
     */
    hit(key) {
      const time = now();
      if (buckets.size > 5000) {
        for (const [k, b] of buckets) {
          if (b.resetAt <= time) buckets.delete(k);
        }
      }
      const bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= time) {
        buckets.set(key, { count: 1, resetAt: time + windowMs });
        return;
      }
      if (bucket.count >= max) {
        const seconds = Math.ceil((bucket.resetAt - time) / 1000);
        throw new AppError(
          429,
          "RATE_LIMITED",
          `Too many attempts. Try again in ${seconds} seconds.`,
        );
      }
      bucket.count += 1;
    },

    /** @param {string} key */
    reset(key) {
      buckets.delete(key);
    },

    clear() {
      buckets.clear();
    },
  };
}

/**
 * Express middleware bound to a limiter. The key is the client address plus the email, so one
 * busy address cannot lock out an unrelated account and one account is safe behind a shared IP.
 *
 * @param {ReturnType<typeof createRateLimiter>} limiter
 * @returns {import("express").RequestHandler}
 */
export function rateLimitMiddleware(limiter) {
  return (req, _res, next) => {
    const email = typeof req.body?.email === "string" ? req.body.email.toLowerCase() : "";
    try {
      limiter.hit(`${req.ip ?? "unknown"}|${email}`);
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Per-user burst rate limiter for expensive AI / grading endpoints (OWASP API4).
 * Admins bypass burst limits; keys by authenticated user ID (or IP fallback).
 *
 * @param {ReturnType<typeof createRateLimiter>} limiter
 * @param {string} scope
 * @returns {import("express").RequestHandler}
 */
export function userRateLimitMiddleware(limiter, scope) {
  return (req, _res, next) => {
    if (req.user?.role === "ADMIN") {
      next();
      return;
    }
    const actor = req.user?.id ?? req.ip ?? "unknown";
    try {
      limiter.hit(`${scope}|${actor}`);
      next();
    } catch (error) {
      next(error);
    }
  };
}
