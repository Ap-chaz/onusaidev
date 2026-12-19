import { Router } from "express";

import { createAuthController } from "../controllers/auth.controller.js";
import { createRateLimiter, rateLimitMiddleware } from "../middleware/rate-limit.js";
import { validate } from "../middleware/validate.js";
import {
  codeSchema,
  forgotPasswordSchema,
  loginSchema,
  passwordOnlySchema,
  registerSchema,
  resetSchema,
  verifyOtpSchema,
} from "../validators/auth.validator.js";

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
  const registerBurst = rateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, max: 25 }),
  );
  const controller = createAuthController({ service, config, limiter });

  router.get("/csrf", controller.csrf);
  router.post("/register", registerBurst, validate({ body: registerSchema }), controller.register);
  router.post("/login", limitLogin, validate({ body: loginSchema }), controller.login);
  router.post("/mfa/verify", auth.requireAuth, validate({ body: codeSchema }), controller.verifyMfa);
  router.get("/me", auth.requireAuth, controller.me);
  router.post("/logout", auth.requireAuth, controller.logout);
  router.post(
    "/forgot-password",
    limitLogin,
    validate({ body: forgotPasswordSchema }),
    controller.forgotPassword,
  );
  router.post("/reset-password", validate({ body: resetSchema }), controller.resetPassword);
  router.post("/verify-email", limitLogin, validate({ body: verifyOtpSchema }), controller.verifyEmail);
  router.post("/resend-verification", auth.requireAuth, limitLogin, controller.resendVerification);

  // Setup and enable run before the second factor exists, so they must not require it.
  router.post("/mfa/setup", auth.requireAuth, controller.setupMfa);
  router.post("/mfa/enable", auth.requireAuth, validate({ body: codeSchema }), controller.enableMfa);
  router.post(
    "/mfa/disable",
    auth.requireAuth,
    auth.requireMfaVerified,
    validate({ body: passwordOnlySchema }),
    controller.disableMfa,
  );
  router.post(
    "/mfa/recovery-codes",
    auth.requireAuth,
    auth.requireMfaVerified,
    controller.regenerateRecoveryCodes,
  );

  return router;
}
