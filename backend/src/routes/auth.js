import { Router } from "express";
import { z } from "zod";

import { clearCsrfCookie, clearSessionCookie, issueCsrfToken, setSessionCookie } from "../lib/cookies.js";
import { toUserDto } from "../lib/dto.js";
import { createRateLimiter, rateLimitMiddleware } from "../middleware/rate-limit.js";
import { validate } from "../middleware/validate.js";

const email = z.string().trim().toLowerCase().email().max(191);
const password = z.string().min(12, "Use at least 12 characters.").max(128);
const token = z.string().trim().min(20).max(200);

const registerSchema = z
  .object({
    email,
    fullName: z.string().trim().min(2).max(160),
    password,
    institutionId: z.string().trim().min(1).max(64).optional(),
    studyLevel: z.enum(["LLB_1", "LLB_2", "LLB_3", "LLB_4", "KSL_ATP"]).optional(),
    language: z.enum(["EN", "SW"]).optional(),
  })
  .strict();

const loginSchema = z
  .object({ email, password: z.string().min(1).max(128) })
  .strict();

const codeSchema = z.object({ code: z.string().trim().min(6).max(20) }).strict();
const resetSchema = z.object({ token, password }).strict();
const tokenSchema = z.object({ token }).strict();
const passwordOnlySchema = z.object({ password: z.string().min(1).max(128) }).strict();

/**
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   service: ReturnType<typeof import("../services/auth.service.js").createAuthService>,
 *   config: import("../config/env.js").AppConfig
 * }} deps
 */
export function authRouter({ auth, service, config }) {
  const router = Router();

  const limiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: Math.max(config.loginMaxAttempts, 5) * 4,
  });
  const limitLogin = rateLimitMiddleware(limiter);

  /**
   * @param {import("express").Request} req
   */
  const context = (req) => ({
    ip: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
    requestId: typeof req.id === "string" ? req.id : null,
  });

  router.get("/csrf", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ csrfToken: issueCsrfToken(res, config) });
  });

  router.post("/register", validate({ body: registerSchema }), async (req, res) => {
    const result = await service.register(req.body, context(req));
    res.status(201).json(result);
  });

  router.post("/login", limitLogin, validate({ body: loginSchema }), async (req, res) => {
    const result = await service.login(
      { ...req.body, currentSessionId: req.session?.id ?? null },
      context(req),
    );
    setSessionCookie(res, config, result.token);
    issueCsrfToken(res, config);
    limiter.reset(`${req.ip ?? "unknown"}|${req.body.email}`);
    res.status(200).json({ user: result.user, mfa: result.mfa });
  });

  router.post("/mfa/verify", auth.requireAuth, validate({ body: codeSchema }), async (req, res) => {
    const result = await service.verifyMfa(
      { session: req.session, code: req.body.code },
      context(req),
    );
    issueCsrfToken(res, config);
    res.status(200).json(result);
  });

  router.get("/me", auth.requireAuth, (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      user: toUserDto(req.user),
      session: { mfaPending: Boolean(config.adminMfaRequired && req.user.role === "ADMIN" && !req.session.mfaVerifiedAt) },
    });
  });

  router.post("/logout", auth.requireAuth, async (req, res) => {
    await service.logout({ session: req.session }, context(req));
    clearSessionCookie(res, config);
    clearCsrfCookie(res, config);
    res.status(200).json({ ok: true });
  });

  router.post("/forgot-password", limitLogin, validate({ body: z.object({ email }).strict() }), async (req, res) => {
    const result = await service.forgotPassword({ email: req.body.email }, context(req));
    res.status(200).json(result);
  });

  router.post("/reset-password", validate({ body: resetSchema }), async (req, res) => {
    const result = await service.resetPassword(req.body, context(req));
    clearSessionCookie(res, config);
    res.status(200).json(result);
  });

  router.post("/verify-email", validate({ body: tokenSchema }), async (req, res) => {
        const result = await service.verifyEmail({ token: req.body.token }, context(req));
    res.status(200).json(result);
  });

  router.post(
    "/resend-verification",
    auth.requireAuth,
    async (req, res) => {
      const result = await service.resendVerification({ user: req.user }, context(req));
      res.status(200).json(result);
    },
  );

  // Setup and enable run before the second factor exists, so they must not require it.
  router.post("/mfa/setup", auth.requireAuth, async (req, res) => {
    const result = await service.setupMfa({ user: req.user });
    res.status(200).json(result);
  });

  router.post(
    "/mfa/enable",
    auth.requireAuth,
    validate({ body: codeSchema }),
    async (req, res) => {
      const result = await service.enableMfa(
        { user: req.user, code: req.body.code },
        context(req),
      );
      issueCsrfToken(res, config);
      res.status(200).json(result);
    },
  );

  router.post(
    "/mfa/disable",
    auth.requireAuth,
    auth.requireMfaVerified,
    validate({ body: passwordOnlySchema }),
    async (req, res) => {
      const result = await service.disableMfa(
        { user: req.user, password: req.body.password },
        context(req),
      );
      res.status(200).json(result);
    },
  );

  router.post(
    "/mfa/recovery-codes",
    auth.requireAuth,
    auth.requireMfaVerified,
    async (req, res) => {
      const result = await service.regenerateRecoveryCodes(
        { user: req.user },
        context(req),
      );
      res.status(200).json(result);
    },
  );

  return router;
}
