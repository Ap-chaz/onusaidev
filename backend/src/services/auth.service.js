import {
  AppError,
  badRequest,
  conflict,
  forbidden,
  unauthorized,
} from "../lib/app-error.js";
import { decryptSecret, encryptSecret, sha256Hex } from "../lib/crypto.js";
import { toUserDto } from "../lib/dto.js";
import { hashPassword, needsRehash, verifyPassword } from "../lib/password.js";
import {
  generateTotpSecret,
  otpauthUrl,
  verifyTotp,
} from "../lib/totp.js";
import { newOpaqueToken, newRecoveryCode, normalizeRecoveryCode } from "../lib/tokens.js";

const RESET_TTL_MS = 60 * 60 * 1000;
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RECOVERY_CODE_COUNT = 10;

/**
 * @typedef {object} RequestContext
 * @property {string | null} [ip]
 * @property {string | null} [userAgent]
 * @property {string | null} [requestId]
 */

/**
 * Identity rules: registration, login, lockout, sessions, password reset, email verification
 * and admin TOTP. Database access is injected so the rules can be tested without MySQL.
 *
 * @param {{
 *   db: any,
 *   config: import("../config/env.js").AppConfig,
 *   mailer: { send: (message: { to: string, subject: string, text: string }) => Promise<unknown> },
 *   logger: import("pino").Logger,
 *   now?: () => Date
 * }} deps
 */
export function createAuthService({ db, config, mailer, logger, now = () => new Date() }) {
  /** @type {Promise<string> | null} */
  let timingHash = null;
  const dummyHash = () => (timingHash ??= hashPassword("onus-timing-equalizer-not-a-password"));

  /**
   * @param {{ actorId?: string | null, actorLabel: string, action: string, targetType?: string, targetId?: string | null, detail: string, outcome?: "SUCCESS" | "FAILURE" } & RequestContext} entry
   */
  async function audit(entry) {
    try {
      await db.auditLog.create({
        data: {
          actorId: entry.actorId ?? null,
          actorLabel: (entry.actorLabel || "anonymous").slice(0, 160),
          action: entry.action.slice(0, 80),
          targetType: (entry.targetType ?? "user").slice(0, 60),
          targetId: entry.targetId ?? null,
          detail: entry.detail.slice(0, 500),
          outcome: entry.outcome ?? "SUCCESS",
          ipAddress: entry.ip ?? null,
          userAgent: entry.userAgent?.slice(0, 255) ?? null,
          requestId: entry.requestId ?? null,
        },
      });
    } catch (error) {
      logger.warn({ err: error }, "Audit write failed");
    }
  }

  /**
   * @param {any} user
   * @param {RequestContext} context
   */
  async function createSession(user, context) {
    const token = newOpaqueToken();
    const idleMinutes =
      user.role === "ADMIN" ? config.sessionIdleAdminMinutes : config.sessionIdleStudentMinutes;
    const requiresSecondFactor = user.role === "ADMIN" && config.adminMfaRequired;

    const session = await db.session.create({
      data: {
        userId: user.id,
        tokenHash: sha256Hex(token),
        ipAddress: context.ip ?? null,
        userAgent: context.userAgent?.slice(0, 255) ?? null,
        expiresAt: new Date(now().getTime() + idleMinutes * 60_000),
        mfaVerifiedAt: requiresSecondFactor ? null : now(),
      },
    });

    return { token, session };
  }

  /**
   * Count a failed password and lock the account after the configured number of attempts.
   *
   * @param {any} user
   */
  async function recordFailure(user) {
    const attempts = user.failedLoginCount + 1;
    const locked = attempts >= config.loginMaxAttempts;
    await db.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: locked ? 0 : attempts,
        lockedUntil: locked
          ? new Date(now().getTime() + config.loginLockoutMinutes * 60_000)
          : null,
      },
    });
  }

  return {
    /**
     * @param {{ email: string, fullName: string, password: string, institutionId?: string | null, studyLevel?: string | null, language?: string }} input
     * @param {RequestContext} context
     */
    async register(input, context) {
      const email = input.email.trim().toLowerCase();
      const existing = await db.user.findUnique({ where: { email } });
      if (existing) {
        throw conflict("An account with this email already exists.");
      }

      const user = await db.user.create({
        data: {
          email,
          fullName: input.fullName.trim(),
          passwordHash: await hashPassword(input.password),
          status: "PENDING",
          institutionId: input.institutionId ?? null,
          studyLevel: input.studyLevel ?? null,
          language: input.language ?? "EN",
        },
      });

      const token = newOpaqueToken();
      await db.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256Hex(token),
          expiresAt: new Date(now().getTime() + VERIFY_TTL_MS),
        },
      });

      await mailer
        .send({
          to: email,
          subject: "Verify your Onus AI email",
          text: `Open this link to verify your email: ${config.appOrigin}/verify-email?token=${token}`,
        })
        .catch((error) => logger.warn({ err: error }, "Verification email failed"));

      await audit({
        actorId: user.id,
        actorLabel: email,
        action: "auth.register",
        targetId: user.id,
        detail: "Account created",
        ...context,
      });

      return { user: toUserDto(user) };
    },

    /**
     * @param {{ email: string, password: string, currentSessionId?: string | null }} input
     * @param {RequestContext} context
     */
    async login(input, context) {
      const email = input.email.trim().toLowerCase();
      const user = await db.user.findUnique({ where: { email } });

      if (user?.lockedUntil && user.lockedUntil.getTime() > now().getTime()) {
        await audit({
          actorId: user.id,
          actorLabel: email,
          action: "auth.login",
          detail: "Account locked",
          outcome: "FAILURE",
          ...context,
        });
        throw new AppError(
          429,
          "ACCOUNT_LOCKED",
          "Too many failed attempts. Try again later.",
        );
      }

      // Always run one verification so an unknown email costs the same time as a wrong password.
      const passwordOk = user
        ? await verifyPassword(user.passwordHash, input.password)
        : (await verifyPassword(await dummyHash(), input.password), false);

      if (!user || !passwordOk) {
        if (user) await recordFailure(user);
        await audit({
          actorId: user?.id ?? null,
          actorLabel: email,
          action: "auth.login",
          detail: "Invalid credentials",
          outcome: "FAILURE",
          ...context,
        });
        throw unauthorized("Email or password is not correct.");
      }

      if (user.status === "SUSPENDED") {
        await audit({
          actorId: user.id,
          actorLabel: email,
          action: "auth.login",
          detail: "Account suspended",
          outcome: "FAILURE",
          ...context,
        });
        throw forbidden("This account is suspended. Please contact support.");
      }

      // Upgrade an old Argon2 hash without asking the user for anything.
      const passwordHash = needsRehash(user.passwordHash)
        ? await hashPassword(input.password)
        : user.passwordHash;

      const updated = await db.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          failedLoginCount: 0,
          lockedUntil: null,
          lastLoginAt: now(),
        },
      });

      // Rotate: a session that existed before login never continues.
      if (input.currentSessionId) {
        await db.session.update({
          where: { id: input.currentSessionId },
          data: { revokedAt: now() },
        });
      }

      const { token } = await createSession(updated, context);
      const requiresMfa = updated.role === "ADMIN" && config.adminMfaRequired;

      await audit({
        actorId: updated.id,
        actorLabel: email,
        action: "auth.login",
        detail: requiresMfa ? "Password accepted, MFA pending" : "Signed in",
        ...context,
      });

      return {
        token,
        user: toUserDto(updated),
        mfa: { required: requiresMfa, enrolled: Boolean(updated.mfaEnabled) },
      };
    },

    /**
     * @param {{ session: any, code: string }} input
     * @param {RequestContext} context
     */
    async verifyMfa({ session, code }, context) {
      const user = session.user ?? (await db.user.findUnique({ where: { id: session.userId } }));
      if (!user) throw unauthorized();
      if (!user.mfaEnabled || !user.mfaSecret) {
        throw conflict("Two-step verification is not set up for this account.");
      }

      const secret = decryptSecret(user.mfaSecret, config.sessionSecret);
      let valid = verifyTotp(secret, code);
      let usedRecoveryCode = false;

      if (!valid) {
        const codeHash = sha256Hex(normalizeRecoveryCode(code));
        const record = await db.mfaRecoveryCode.findUnique({ where: { codeHash } });
        if (record && record.userId === user.id && !record.usedAt) {
          valid = true;
          usedRecoveryCode = true;
          await db.mfaRecoveryCode.update({
            where: { id: record.id },
            data: { usedAt: now() },
          });
        }
      }

      if (!valid) {
        await audit({
          actorId: user.id,
          actorLabel: user.email,
          action: "auth.mfa_verify",
          detail: "Wrong verification code",
          outcome: "FAILURE",
          ...context,
        });
        throw unauthorized("The verification code is not correct.");
      }

      await db.session.update({
        where: { id: session.id },
        data: { mfaVerifiedAt: now() },
      });

      await audit({
        actorId: user.id,
        actorLabel: user.email,
        action: "auth.mfa_verify",
        detail: usedRecoveryCode ? "Recovery code used" : "TOTP accepted",
        ...context,
      });

      return { user: toUserDto(user) };
    },

    /**
     * @param {{ session: any }} input
     * @param {RequestContext} context
     */
    async logout({ session }, context) {
      if (!session) return { ok: true };
      await db.session.update({ where: { id: session.id }, data: { revokedAt: now() } });
      await audit({
        actorId: session.userId,
        actorLabel: session.user?.email ?? "unknown",
        action: "auth.logout",
        detail: "Session revoked",
        ...context,
      });
      return { ok: true };
    },

    /**
     * @param {{ user: any }} input
     */
    async setupMfa({ user }) {
      if (user.mfaEnabled) {
        throw conflict("Two-step verification is already enabled.");
      }
      const secret = generateTotpSecret();
      await db.user.update({
        where: { id: user.id },
        data: { mfaSecret: encryptSecret(secret, config.sessionSecret), mfaEnabled: false },
      });
      return {
        secret,
        otpauthUrl: otpauthUrl({ secret, accountName: user.email }),
      };
    },

    /**
     * @param {{ user: any, code: string }} input
     * @param {RequestContext} context
     */
    async enableMfa({ user, code }, context) {
      if (user.mfaEnabled) throw conflict("Two-step verification is already enabled.");
      if (!user.mfaSecret) throw badRequest("Start the two-step setup first.");

      const secret = decryptSecret(user.mfaSecret, config.sessionSecret);
      if (!verifyTotp(secret, code)) {
        throw unauthorized("The verification code is not correct.");
      }

      await db.user.update({ where: { id: user.id }, data: { mfaEnabled: true } });
      await db.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });

      const recoveryCodes = [];
      for (let index = 0; index < RECOVERY_CODE_COUNT; index += 1) {
        const plain = newRecoveryCode();
        recoveryCodes.push(plain);
        await db.mfaRecoveryCode.create({
          data: { userId: user.id, codeHash: sha256Hex(normalizeRecoveryCode(plain)) },
        });
      }

      await audit({
        actorId: user.id,
        actorLabel: user.email,
        action: "auth.mfa_enable",
        detail: "TOTP enrolled, recovery codes issued",
        ...context,
      });

      return { recoveryCodes };
    },

    /**
     * @param {{ user: any, password: string }} input
     * @param {RequestContext} context
     */
    async disableMfa({ user, password }, context) {
      if (!user.mfaEnabled) throw badRequest("Two-step verification is not enabled.");
      const fresh = await db.user.findUnique({ where: { id: user.id } });
      if (!fresh || !(await verifyPassword(fresh.passwordHash, password))) {
        throw unauthorized("Your password is not correct.");
      }

      await db.user.update({
        where: { id: user.id },
        data: { mfaEnabled: false, mfaSecret: null },
      });
      await db.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });

      await audit({
        actorId: user.id,
        actorLabel: user.email,
        action: "auth.mfa_disable",
        detail: "TOTP removed",
        ...context,
      });

      return { ok: true };
    },

    /**
     * @param {{ user: any }} input
     * @param {RequestContext} context
     */
    async regenerateRecoveryCodes({ user }, context) {
      if (!user.mfaEnabled) throw badRequest("Two-step verification is not enabled.");

      await db.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      const recoveryCodes = [];
      for (let index = 0; index < RECOVERY_CODE_COUNT; index += 1) {
        const plain = newRecoveryCode();
        recoveryCodes.push(plain);
        await db.mfaRecoveryCode.create({
          data: { userId: user.id, codeHash: sha256Hex(normalizeRecoveryCode(plain)) },
        });
      }

      await audit({
        actorId: user.id,
        actorLabel: user.email,
        action: "auth.mfa_recovery_codes",
        detail: "Recovery codes regenerated",
        ...context,
      });

      return { recoveryCodes };
    },

    /**
     * @param {{ email: string }} input
     * @param {RequestContext} context
     */
    async forgotPassword({ email }, context) {
      const normalized = email.trim().toLowerCase();
      const user = await db.user.findUnique({ where: { email: normalized } });

      // Same answer for a known and an unknown address.
      if (!user) return { delivered: true };

      const token = newOpaqueToken();
      await db.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256Hex(token),
          expiresAt: new Date(now().getTime() + RESET_TTL_MS),
        },
      });

      await mailer
        .send({
          to: normalized,
          subject: "Reset your Onus AI password",
          text: `Open this link to choose a new password: ${config.appOrigin}/reset-password?token=${token}`,
        })
        .catch((error) => logger.warn({ err: error }, "Password reset email failed"));

      await audit({
        actorId: user.id,
        actorLabel: normalized,
        action: "auth.forgot_password",
        detail: "Reset link issued",
        ...context,
      });

      return { delivered: true };
    },

    /**
     * @param {{ token: string, password: string }} input
     * @param {RequestContext} context
     */
    async resetPassword({ token, password }, context) {
      const record = await db.passwordResetToken.findUnique({
        where: { tokenHash: sha256Hex(token) },
      });

      if (!record || record.usedAt || record.expiresAt.getTime() <= now().getTime()) {
        throw badRequest("This reset link is not valid or has expired.", "INVALID_TOKEN");
      }

      await db.user.update({
        where: { id: record.userId },
        data: {
          passwordHash: await hashPassword(password),
          passwordChangedAt: now(),
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      await db.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: now() },
      });
      // A password change ends every other session.
      await db.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now() },
      });

      const user = await db.user.findUnique({ where: { id: record.userId } });
      await audit({
        actorId: record.userId,
        actorLabel: user?.email ?? "unknown",
        action: "auth.reset_password",
        detail: "Password reset, all sessions revoked",
        ...context,
      });

      return { ok: true };
    },

    /**
     * @param {{ token: string }} input
     * @param {RequestContext} context
     */
    async verifyEmail({ token }, context) {
      const record = await db.emailVerificationToken.findUnique({
        where: { tokenHash: sha256Hex(token) },
      });

      if (!record || record.usedAt || record.expiresAt.getTime() <= now().getTime()) {
        throw badRequest("This verification link is not valid or has expired.", "INVALID_TOKEN");
      }

      await db.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: now(), status: "ACTIVE" },
      });
      await db.emailVerificationToken.update({
        where: { id: record.id },
        data: { usedAt: now() },
      });

      const user = await db.user.findUnique({ where: { id: record.userId } });
      await audit({
        actorId: record.userId,
        actorLabel: user?.email ?? "unknown",
        action: "auth.verify_email",
        detail: "Email verified",
        ...context,
      });

      return { user: toUserDto(user) };
    },

    /**
     * @param {{ user: any }} input
     * @param {RequestContext} context
     */
    async resendVerification({ user }, context) {
      if (user.emailVerifiedAt) throw conflict("This email is already verified.");

      const token = newOpaqueToken();
      await db.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256Hex(token),
          expiresAt: new Date(now().getTime() + VERIFY_TTL_MS),
        },
      });

      await mailer
        .send({
          to: user.email,
          subject: "Verify your Onus AI email",
          text: `Open this link to verify your email: ${config.appOrigin}/verify-email?token=${token}`,
        })
        .catch((error) => logger.warn({ err: error }, "Verification email failed"));

      await audit({
        actorId: user.id,
        actorLabel: user.email,
        action: "auth.resend_verification",
        detail: "Verification link reissued",
        ...context,
      });

      return { delivered: true };
    },
  };
}
