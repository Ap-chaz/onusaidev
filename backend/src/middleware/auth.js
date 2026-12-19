import { AppError, forbidden, unauthorized } from "../utils/app-error.js";
import { sha256Hex } from "../utils/crypto.js";

/**
 * Load the session from the cookie, reject revoked or expired sessions, and expose
 * `req.user` / `req.session` to the routes. Never throws for an anonymous request.
 *
 * @param {{ repos: ReturnType<typeof import("../repositories/index.js").createRepositories>,
 *   config: import("../config/env.js").AppConfig }} deps
 */
export function createAuthMiddleware({ repos, config }) {
  /** @type {import("express").RequestHandler} */
  async function attachSession(req, _res, next) {
    try {
      const raw = req.cookies?.[config.sessionCookieName];
      if (typeof raw !== "string" || raw.length < 20) {
        next();
        return;
      }

      const session = await repos.sessions.findByTokenHash(sha256Hex(raw));
      if (!session) {
        next();
        return;
      }

      const rawUser = await repos.users.findById(session.userId);
      if (!rawUser) {
        next();
        return;
      }

      if (rawUser.activeSessionToken && session.tokenHash !== rawUser.activeSessionToken) {
        req.sessionReplaced = true;
        next();
        return;
      }

      const user =
        typeof repos.users.refreshCreditsAndPlan === "function"
          ? await repos.users.refreshCreditsAndPlan(rawUser, new Date())
          : rawUser;

      const time = Date.now();
      const absoluteMs = config.sessionAbsoluteDays * 24 * 60 * 60 * 1000;
      if (
        session.revokedAt ||
        session.expiresAt.getTime() <= time ||
        session.createdAt.getTime() + absoluteMs <= time
      ) {
        next();
        return;
      }

      req.session = session;
      req.user = user;

      // Sliding idle expiry. Write at most once a minute to keep reads cheap.
      if (time - session.lastUsedAt.getTime() > 60_000) {
        const idleMinutes =
          user.role === "ADMIN"
            ? config.sessionIdleAdminMinutes
            : config.sessionIdleStudentMinutes;
        repos.sessions
          .update(session.id, {
            lastUsedAt: new Date(time),
            expiresAt: new Date(time + idleMinutes * 60_000),
          })
          .catch(() => {
            // A failed touch must not fail the request.
          });
      }

      next();
    } catch (error) {
      next(error);
    }
  }

  /** @type {import("express").RequestHandler} */
  function requireAuth(req, _res, next) {
    if (req.sessionReplaced) {
      next(
        new AppError(
          401,
          "SESSION_REPLACED",
          "Your session was signed in on another device. Please sign in again.",
        ),
      );
      return;
    }
    if (!req.user || !req.session) {
      next(unauthorized());
      return;
    }
    next();
  }

  /**
   * Admin sessions stay "pending" until the second factor passes.
   *
   * @type {import("express").RequestHandler}
   */
  function requireMfaVerified(req, _res, next) {
    if (!req.user || !req.session) {
      next(unauthorized());
      return;
    }
    if (config.adminMfaRequired && req.user.role === "ADMIN" && !req.session.mfaVerifiedAt) {
      next(new AppError(403, "MFA_REQUIRED", "Two-step verification is required."));
      return;
    }
    next();
  }

  /**
   * @param {...("STUDENT" | "LECTURER" | "ADMIN")} roles
   * @returns {import("express").RequestHandler}
   */
  function requireRole(...roles) {
    return (req, _res, next) => {
      if (!req.user || !req.session) {
        next(unauthorized());
        return;
      }
      if (!roles.includes(req.user.role)) {
        next(forbidden());
        return;
      }
      next();
    };
  }

  return { attachSession, requireAuth, requireMfaVerified, requireRole };
}
