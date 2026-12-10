import {
  clearCsrfCookie,
  clearSessionCookie,
  issueCsrfToken,
  setSessionCookie,
} from "../utils/cookies.js";
import { toUserDto } from "../utils/dto.js";
import { requestContext } from "../utils/request-context.js";

/**
 * @param {{
 *   service: ReturnType<typeof import("../services/auth.service.js").createAuthService>,
 *   config: import("../config/env.js").AppConfig,
 *   limiter: ReturnType<typeof import("../middleware/rate-limit.js").createRateLimiter>
 * }} deps
 */
export function createAuthController({ service, config, limiter }) {
  return {
    /** @type {import("express").RequestHandler} */
    csrf(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ csrfToken: issueCsrfToken(res, config) });
    },

    /** @type {import("express").RequestHandler} */
    async register(req, res) {
      const result = await service.register(req.body, requestContext(req));
      res.status(201).json(result);
    },

    /** @type {import("express").RequestHandler} */
    async login(req, res) {
      const result = await service.login(
        { ...req.body, currentSessionId: req.session?.id ?? null },
        requestContext(req),
      );
      setSessionCookie(res, config, result.token);
      issueCsrfToken(res, config);
      limiter.reset(`${req.ip ?? "unknown"}|${req.body.email}`);
      res.status(200).json({ user: result.user, mfa: result.mfa });
    },

    /** @type {import("express").RequestHandler} */
    async verifyMfa(req, res) {
      const result = await service.verifyMfa(
        { session: req.session, code: req.body.code },
        requestContext(req),
      );
      issueCsrfToken(res, config);
      res.status(200).json(result);
    },

    /** @type {import("express").RequestHandler} */
    me(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({
        user: toUserDto(req.user),
        session: {
          mfaPending: Boolean(
            config.adminMfaRequired && req.user.role === "ADMIN" && !req.session.mfaVerifiedAt,
          ),
        },
      });
    },

    /** @type {import("express").RequestHandler} */
    async logout(req, res) {
      await service.logout({ session: req.session }, requestContext(req));
      clearSessionCookie(res, config);
      clearCsrfCookie(res, config);
      res.status(200).json({ ok: true });
    },

    /** @type {import("express").RequestHandler} */
    async forgotPassword(req, res) {
      const result = await service.forgotPassword({ email: req.body.email }, requestContext(req));
      res.status(200).json(result);
    },

    /** @type {import("express").RequestHandler} */
    async resetPassword(req, res) {
      const result = await service.resetPassword(req.body, requestContext(req));
      clearSessionCookie(res, config);
      res.status(200).json(result);
    },

    /** @type {import("express").RequestHandler} */
    async verifyEmail(req, res) {
      const result = await service.verifyEmail(
        { otp: req.body.otp, email: req.body.email, user: req.user ?? null },
        requestContext(req),
      );
      res.status(200).json(result);
    },

    /** @type {import("express").RequestHandler} */
    async resendVerification(req, res) {
      const result = await service.resendVerification({ user: req.user }, requestContext(req));
      res.status(200).json(result);
    },

    /** @type {import("express").RequestHandler} */
    async setupMfa(req, res) {
      const result = await service.setupMfa({ user: req.user });
      res.status(200).json(result);
    },

    /** @type {import("express").RequestHandler} */
    async enableMfa(req, res) {
      const result = await service.enableMfa(
        { user: req.user, code: req.body.code },
        requestContext(req),
      );
      issueCsrfToken(res, config);
      res.status(200).json(result);
    },

    /** @type {import("express").RequestHandler} */
    async disableMfa(req, res) {
      const result = await service.disableMfa(
        { user: req.user, password: req.body.password },
        requestContext(req),
      );
      res.status(200).json(result);
    },

    /** @type {import("express").RequestHandler} */
    async regenerateRecoveryCodes(req, res) {
      const result = await service.regenerateRecoveryCodes({ user: req.user }, requestContext(req));
      res.status(200).json(result);
    },
  };
}
