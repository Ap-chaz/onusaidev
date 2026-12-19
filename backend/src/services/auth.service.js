import {
  AppError,
  badRequest,
  conflict,
  forbidden,
  unauthorized,
} from "../utils/app-error.js";
import {
  isDisposableEmailDomain,
  normalizeEmailForUniqueness,
  normalizeKenyanPhoneE164,
} from "../utils/anti-abuse.js";
import { FREE_DAILY_CREDITS, nextNairobiMidnight } from "../config/plans.js";
import { decryptSecret, encryptSecret, sha256Hex } from "../utils/crypto.js";
import { toUserDto } from "../utils/dto.js";
import { hashPassword, needsRehash, verifyPassword } from "../utils/password.js";
import { generateTotpSecret, otpauthUrl, verifyTotp } from "../utils/totp.js";
import { newOpaqueToken, newOtpCode, newRecoveryCode, normalizeRecoveryCode } from "../utils/tokens.js";
import { renderOnusEmail } from "../integrations/mail.js";

const RESET_TTL_MS = 60 * 60 * 1000;
const VERIFY_TTL_MS = 15 * 60 * 1000;
const RECOVERY_CODE_COUNT = 10;

/**
 * @typedef {object} RequestContext
 * @property {string | null} [ip]
 * @property {string | null} [userAgent]
 * @property {string | null} [requestId]
 */

/**
 * Identity rules: registration, login, lockout, sessions, password reset, email verification
 * and admin TOTP. Database access goes through injected repositories.
 *
 * @param {{
 *   repos: ReturnType<typeof import("../repositories/index.js").createRepositories>,
 *   config: import("../config/env.js").AppConfig,
 *   mailer: { send: (message: { to: string, subject: string, text: string }) => Promise<unknown> },
 *   logger: import("pino").Logger,
 *   now?: () => Date
 * }} deps
 */
export function createAuthService({ repos, config, mailer, logger, now = () => new Date() }) {
  /** @type {Promise<string> | null} */
  let timingHash = null;
  const dummyHash = () => (timingHash ??= hashPassword("onus-timing-equalizer-not-a-password"));

  /**
   * @param {{ actorId?: string | null, actorLabel: string, action: string, targetType?: string,
   *   targetId?: string | null, detail: string, outcome?: "SUCCESS" | "FAILURE" } & RequestContext} entry
   */
  async function audit(entry) {
    try {
      await repos.audit.record({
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
    const tokenHash = sha256Hex(token);
    const idleMinutes =
      user.role === "ADMIN" ? config.sessionIdleAdminMinutes : config.sessionIdleStudentMinutes;
    const requiresSecondFactor = user.role === "ADMIN" && config.adminMfaRequired;

    await repos.sessions.create({
      userId: user.id,
      tokenHash,
      ipAddress: context.ip ?? null,
      userAgent: context.userAgent?.slice(0, 255) ?? null,
      expiresAt: new Date(now().getTime() + idleMinutes * 60_000),
      mfaVerifiedAt: requiresSecondFactor ? null : now(),
    });

    await repos.users.update(user.id, { activeSessionToken: tokenHash });

    return { token };
  }

  /**
   * Count a failed password and lock the account after the configured number of attempts.
   *
   * @param {any} user
   */
  async function recordFailure(user) {
    const attempts = user.failedLoginCount + 1;
    const locked = attempts >= config.loginMaxAttempts;
    await repos.users.update(user.id, {
      failedLoginCount: locked ? 0 : attempts,
      lockedUntil: locked
        ? new Date(now().getTime() + config.loginLockoutMinutes * 60_000)
        : null,
    });
  }

  /** @param {{ id: string, email: string }} user */
  async function issueVerificationOtp(user) {
    const otp = newOtpCode();
    await repos.verifyTokens.create({
      userId: user.id,
      tokenHash: sha256Hex(`${user.id}:${otp}`),
      expiresAt: new Date(now().getTime() + VERIFY_TTL_MS),
    });

    const rendered = renderOnusEmail({
      eyebrow: "ACCOUNT VERIFICATION",
      title: "Verify your Onus AI email",
      intro: "Enter this 6-digit verification code in Onus AI to activate your account:",
      code: otp,
      note: "This code expires in 15 minutes. If you did not create an Onus AI account, you can safely ignore this email.",
    });

    await mailer
      .send({
        to: user.email,
        subject: `${otp} is your Onus AI verification code`,
        ...rendered,
      })
      .catch((error) => logger.warn({ err: error }, "Verification email failed"));
  }

  return {
    /**
     * @param {{ email: string, fullName: string, password: string, institutionId?: string | null,
     *   studyLevel?: string | null, language?: string }} input
     * @param {RequestContext} context
     */
    async register(input, context) {
      const email = input.email.trim().toLowerCase();
      if (isDisposableEmailDomain(email)) {
        throw badRequest(
          "Disposable or temporary email addresses are not permitted.",
          "DISPOSABLE_EMAIL",
        );
      }

      const normalizedEmail = normalizeEmailForUniqueness(email);
      const existing =
        (await repos.users.findByEmail(email)) ??
        (typeof repos.users.findByNormalizedEmail === "function"
          ? await repos.users.findByNormalizedEmail(normalizedEmail)
          : null);
      if (existing) {
        throw conflict("An account with this email already exists.");
      }

      const phoneNumber = normalizeKenyanPhoneE164(input.phoneNumber);
      if (!phoneNumber) {
        throw badRequest(
          "Enter a valid Kenyan mobile number (e.g. 07XX XXX XXX or 01XX XXX XXX).",
          "INVALID_PHONE",
        );
      }
      if (typeof repos.users.findByPhoneNumber === "function") {
        const phoneMatch = await repos.users.findByPhoneNumber(phoneNumber);
        if (phoneMatch) {
          throw conflict("This phone number is already linked to an Onus AI account.");
        }
      }

      const deviceHash = input.deviceHash?.trim() || null;
      let freeCreditsEligible = true;
      if (deviceHash && typeof repos.users.findByDeviceHash === "function") {
        const existingDevice = await repos.users.findByDeviceHash(deviceHash);
        if (existingDevice) {
          freeCreditsEligible = false;
        }
      }

      let resolvedInstitutionId = input.institutionId ?? null;
      if (!resolvedInstitutionId && input.institution && repos.academic?.listInstitutions) {
        const needle = input.institution.trim().toLowerCase();
        const institutions = await repos.academic.listInstitutions();
        const match = institutions.find(
          (inst) =>
            inst.name.toLowerCase() === needle || inst.slug.toLowerCase() === needle,
        );
        if (match) resolvedInstitutionId = match.id;
      }

      const user = await repos.users.create({
        email,
        fullName: input.fullName.trim(),
        passwordHash: await hashPassword(input.password),
        status: "PENDING",
        institutionId: resolvedInstitutionId,
        institution: input.institution?.trim() ?? null,
        studyLevel: input.studyLevel ?? null,
        studyYear: input.studyYear?.trim() ?? null,
        isVerifiedStudent: email.endsWith(".ac.ke"),
        language: input.language ?? "EN",
        phoneNumber,
        normalizedEmail,
        deviceHash,
        freeCreditsEligible,
        dailyCreditsRemaining: 0,
        creditsResetAt: nextNairobiMidnight(now()),
        bonusCredits: 0,
      });

      await issueVerificationOtp(user);

      await audit({
        actorId: user.id,
        actorLabel: email,
        action: "auth.register",
        targetId: user.id,
        detail: freeCreditsEligible
          ? "Account created"
          : "Account created (device already has free credits)",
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
      const user = await repos.users.findByEmail(email);

      if (user?.lockedUntil && user.lockedUntil.getTime() > now().getTime()) {
        await audit({
          actorId: user.id,
          actorLabel: email,
          action: "auth.login",
          detail: "Account locked",
          outcome: "FAILURE",
          ...context,
        });
        throw new AppError(429, "ACCOUNT_LOCKED", "Too many failed attempts. Try again later.");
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

      const updated = await repos.users.update(user.id, {
        passwordHash,
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: now(),
      });

      // Rotate: a session that existed before login never continues.
      if (input.currentSessionId) {
        await repos.sessions.update(input.currentSessionId, { revokedAt: now() });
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
      const user = session.user ?? (await repos.users.findById(session.userId));
      if (!user) throw unauthorized();
      if (!user.mfaEnabled || !user.mfaSecret) {
        throw conflict("Two-step verification is not set up for this account.");
      }

      const secret = decryptSecret(user.mfaSecret, config.sessionSecret);
      let valid = verifyTotp(secret, code);
      let usedRecoveryCode = false;

      if (!valid) {
        const codeHash = sha256Hex(normalizeRecoveryCode(code));
        const record = await repos.recoveryCodes.findByHash(codeHash);
        if (record && record.userId === user.id && !record.usedAt) {
          valid = true;
          usedRecoveryCode = true;
          await repos.recoveryCodes.markUsed(record.id, now());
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

      await repos.sessions.update(session.id, { mfaVerifiedAt: now() });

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
      await repos.sessions.update(session.id, { revokedAt: now() });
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
      await repos.users.update(user.id, {
        mfaSecret: encryptSecret(secret, config.sessionSecret),
        mfaEnabled: false,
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

      await repos.users.update(user.id, { mfaEnabled: true });
      await repos.recoveryCodes.deleteForUser(user.id);

      const recoveryCodes = [];
      for (let index = 0; index < RECOVERY_CODE_COUNT; index += 1) {
        const plain = newRecoveryCode();
        recoveryCodes.push(plain);
        await repos.recoveryCodes.create({
          userId: user.id,
          codeHash: sha256Hex(normalizeRecoveryCode(plain)),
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
      const fresh = await repos.users.findById(user.id);
      if (!fresh || !(await verifyPassword(fresh.passwordHash, password))) {
        throw unauthorized("Your password is not correct.");
      }

      await repos.users.update(user.id, { mfaEnabled: false, mfaSecret: null });
      await repos.recoveryCodes.deleteForUser(user.id);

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

      await repos.recoveryCodes.deleteForUser(user.id);
      const recoveryCodes = [];
      for (let index = 0; index < RECOVERY_CODE_COUNT; index += 1) {
        const plain = newRecoveryCode();
        recoveryCodes.push(plain);
        await repos.recoveryCodes.create({
          userId: user.id,
          codeHash: sha256Hex(normalizeRecoveryCode(plain)),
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
      const user = await repos.users.findByEmail(normalized);

      // Same answer for a known and an unknown address.
      if (!user) return { delivered: true };

      const token = newOpaqueToken();
      await repos.resetTokens.create({
        userId: user.id,
        tokenHash: sha256Hex(token),
        expiresAt: new Date(now().getTime() + RESET_TTL_MS),
      });

      const rendered = renderOnusEmail({
        eyebrow: "PASSWORD RESET",
        title: "Reset your Onus AI password",
        intro: "We received a request to reset the password for your Onus AI account.",
        ctaLabel: "Choose a new password",
        ctaUrl: `${config.appOrigin}/reset-password?token=${token}`,
        note: "This link expires in 1 hour. If you did not request a password reset, you can ignore this email.",
      });

      await mailer
        .send({
          to: normalized,
          subject: "Reset your Onus AI password",
          ...rendered,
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
      const record = await repos.resetTokens.findByHash(sha256Hex(token));

      if (!record || record.usedAt || record.expiresAt.getTime() <= now().getTime()) {
        throw badRequest("This reset link is not valid or has expired.", "INVALID_TOKEN");
      }

      await repos.users.update(record.userId, {
        passwordHash: await hashPassword(password),
        passwordChangedAt: now(),
        failedLoginCount: 0,
        lockedUntil: null,
      });
      await repos.resetTokens.markUsed(record.id, now());
      // A password change ends every other session.
      await repos.sessions.revokeAllForUser(record.userId, now());

      const user = await repos.users.findById(record.userId);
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
     * @param {{ otp: string, email?: string, user?: any }} input
     * @param {RequestContext} context
     */
    async verifyEmail({ otp, email, user: sessionUser }, context) {
      const targetUser = sessionUser ?? (email ? await repos.users.findByEmail(email) : null);
      const record = targetUser
        ? await repos.verifyTokens.findByHash(sha256Hex(`${targetUser.id}:${otp}`))
        : null;

      if (!targetUser || !record || record.usedAt || record.expiresAt.getTime() <= now().getTime()) {
        throw badRequest("This verification code is not valid or has expired.", "INVALID_TOKEN");
      }

      await repos.users.update(record.userId, {
        emailVerifiedAt: now(),
        status: "ACTIVE",
        dailyCreditsRemaining: targetUser.freeCreditsEligible !== false ? FREE_DAILY_CREDITS : 0,
        creditsResetAt: nextNairobiMidnight(now()),
      });
      await repos.verifyTokens.markUsed(record.id, now());

      const user = await repos.users.findById(record.userId);
      await audit({
        actorId: record.userId,
        actorLabel: user?.email ?? "unknown",
        action: "auth.verify_email",
        detail: "Email verified via OTP",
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

      await issueVerificationOtp(user);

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
