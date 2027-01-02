import { randomUUID } from "node:crypto";

import { nextNairobiMidnight, normalizePlanTier, resolvePlanDailyCredits } from "../config/plans.js";
import { userRow } from "../db/mappers.js";

/** Column allowlist for updates. Keys never come from a request body directly. */
const UPDATABLE = Object.freeze({
  email: "email",
  passwordHash: "password_hash",
  fullName: "full_name",
  role: "role",
  status: "status",
  emailVerifiedAt: "email_verified_at",
  institutionId: "institution_id",
  studyLevel: "study_level",
  language: "language",
  lowDataMode: "low_data_mode",
  subscriptionTier: "subscription_tier",
  planTier: "plan_tier",
  planExpiresAt: "plan_expires_at",
  dailyCreditsRemaining: "daily_credits_remaining",
  creditsResetAt: "credits_reset_at",
  activeSessionToken: "active_session_token",
  phoneNumber: "phone_number",
  normalizedEmail: "normalized_email",
  deviceHash: "device_hash",
  freeCreditsEligible: "free_credits_eligible",
  institution: "institution",
  studyYear: "study_year",
  isVerifiedStudent: "is_verified_student",
  studentIdProofUrl: "student_id_proof_url",
  bonusCredits: "bonus_credits",
  lastLoginAt: "last_login_at",
  passwordChangedAt: "password_changed_at",
  failedLoginCount: "failed_login_count",
  lockedUntil: "locked_until",
  mfaEnabled: "mfa_enabled",
  mfaSecret: "mfa_secret",
});

/**
 * @param {{ role?: string, status?: string, q?: string }} filters
 */
function buildFilters(filters = {}) {
  const clauses = [];
  const values = [];
  if (filters.role) {
    clauses.push("role = ?");
    values.push(filters.role);
  }
  if (filters.status) {
    clauses.push("status = ?");
    values.push(filters.status);
  }
  if (filters.q) {
    clauses.push("email LIKE ?");
    values.push(`%${filters.q.replace(/[%_\\]/g, "\\$&")}%`);
  }
  return { where: clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "", values };
}

/**
 * @param {import("mysql2/promise").Pool} pool
 */
export function createUserRepository(pool) {
  /** @param {string} id */
  async function findById(id) {
    const [rows] = await pool.execute("SELECT * FROM users WHERE id = ? LIMIT 1", [id]);
    return userRow(rows[0]);
  }

  return {
    findById,

    /** @param {string} email */
    async findByEmail(email) {
      const [rows] = await pool.execute("SELECT * FROM users WHERE email = ? LIMIT 1", [email]);
      return userRow(rows[0]);
    },

    /** @param {string} normalizedEmail */
    async findByNormalizedEmail(normalizedEmail) {
      const [rows] = await pool.execute(
        "SELECT * FROM users WHERE normalized_email = ? LIMIT 1",
        [normalizedEmail],
      );
      return userRow(rows[0]);
    },

    /** @param {string} phoneNumber */
    async findByPhoneNumber(phoneNumber) {
      const [rows] = await pool.execute("SELECT * FROM users WHERE phone_number = ? LIMIT 1", [
        phoneNumber,
      ]);
      return userRow(rows[0]);
    },

    /** @param {string} deviceHash */
    async findByDeviceHash(deviceHash) {
      const [rows] = await pool.execute("SELECT * FROM users WHERE device_hash = ? LIMIT 1", [
        deviceHash,
      ]);
      return userRow(rows[0]);
    },

    /**
     * @param {{ email: string, fullName: string, passwordHash: string, status?: string,
     *   language?: string, institutionId?: string | null, studyLevel?: string | null,
     *   phoneNumber?: string | null, normalizedEmail?: string | null, deviceHash?: string | null,
     *   freeCreditsEligible?: boolean, dailyCreditsRemaining?: number, creditsResetAt?: Date }} data
     */
    async create(data) {
      const id = randomUUID();
      await pool.execute(
        `INSERT INTO users (
           id, email, password_hash, full_name, role, status, language, institution_id, study_level,
           phone_number, normalized_email, device_hash, free_credits_eligible,
           daily_credits_remaining, credits_reset_at, institution, study_year, is_verified_student, bonus_credits
         )
         VALUES (?, ?, ?, ?, 'STUDENT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          data.email,
          data.passwordHash,
          data.fullName,
          data.status ?? "PENDING",
          data.language ?? "EN",
          data.institutionId ?? null,
          data.studyLevel ?? null,
          data.phoneNumber ?? null,
          data.normalizedEmail ?? null,
          data.deviceHash ?? null,
          data.freeCreditsEligible === false ? 0 : 1,
          data.dailyCreditsRemaining ?? 4,
          data.creditsResetAt ?? nextNairobiMidnight(),
          data.institution ?? null,
          data.studyYear ?? null,
          data.isVerifiedStudent ? 1 : 0,
          data.bonusCredits ?? 0,
        ],
      );
      return findById(id);
    },

    /**
     * @param {string} id
     * @param {Record<string, unknown>} patch camelCase keys from the allowlist
     */
    async update(id, patch) {
      const sets = [];
      const values = [];
      for (const [key, column] of Object.entries(UPDATABLE)) {
        if (patch[key] === undefined) continue;
        sets.push(`${column} = ?`);
        values.push(
          typeof patch[key] === "boolean" ? Number(patch[key]) : patch[key],
        );
      }
      if (sets.length > 0) {
        await pool.execute(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`, [...values, id]);
      }
      return findById(id);
    },

    /**
     * @param {{ page: number, pageSize: number, role?: string, status?: string, q?: string }} input
     */
    async list({ page, pageSize, ...filters }) {
      const limit = Math.max(1, Math.min(100, Math.trunc(Number(pageSize) || 20)));
      const offset = (Math.max(1, Math.trunc(Number(page) || 1)) - 1) * limit;
      const { where, values } = buildFilters(filters);
      const [rows] = await pool.execute(
        `SELECT * FROM users ${where} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
        values,
      );
      return rows.map(userRow);
    },

    /**
     * @param {{ role?: string, status?: string, q?: string }} [filters]
     */
    async count(filters = {}) {
      const { where, values } = buildFilters(filters);
      const [rows] = await pool.execute(`SELECT COUNT(*) AS total FROM users ${where}`, values);
      return Number(rows[0]?.total ?? 0);
    },

    /**
     * Auto-downgrade expired paid plans and reset daily credits at 00:00 Africa/Nairobi.
     *
     * @param {any} user
     * @param {Date} [at]
     */
    async refreshCreditsAndPlan(user, at = new Date()) {
      if (!user) return null;
      const tier = normalizePlanTier(user.planTier ?? user.subscriptionTier);
      const expired =
        tier !== "free" &&
        user.planExpiresAt &&
        new Date(user.planExpiresAt).getTime() <= at.getTime();
      const needsReset =
        !user.creditsResetAt || at.getTime() >= new Date(user.creditsResetAt).getTime();

      if (!expired && !needsReset) return user;

      const nextTier = expired ? "free" : tier;
      const nextAllowance = resolvePlanDailyCredits({ ...user, planTier: nextTier }) ?? 4;
      const patch = {
        ...(expired ? { planTier: "free", subscriptionTier: "FREE", planExpiresAt: null } : {}),
        dailyCreditsRemaining: nextAllowance,
        creditsResetAt: nextNairobiMidnight(at),
      };
      return this.update(user.id, patch);
    },

    /**
     * Atomically deduct `cost` credits if sufficient balance remains.
     *
     * @param {string} userId
     * @param {number} cost
     */
    async deductCredits(userId, cost) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [rows] = await conn.execute(
          "SELECT daily_credits_remaining, bonus_credits FROM users WHERE id = ? LIMIT 1 FOR UPDATE",
          [userId],
        );
        if (!rows.length) {
          await conn.rollback();
          return { ok: false, user: null };
        }
        const daily = Number(rows[0].daily_credits_remaining ?? 0);
        const bonus = Number(rows[0].bonus_credits ?? 0);
        if (daily + bonus < cost) {
          await conn.rollback();
          return { ok: false, user: await findById(userId) };
        }
        const dailyUse = Math.min(daily, cost);
        const bonusUse = cost - dailyUse;
        await conn.execute(
          `UPDATE users
           SET daily_credits_remaining = daily_credits_remaining - ?,
               bonus_credits = bonus_credits - ?
           WHERE id = ?`,
          [dailyUse, bonusUse, userId],
        );
        await conn.commit();
        return { ok: true, user: await findById(userId), dailyUsed: dailyUse, bonusUsed: bonusUse };
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    },

    /** @param {string} userId @param {number} amount */
    async addBonusCredits(userId, amount) {
      await pool.execute(
        "UPDATE users SET bonus_credits = bonus_credits + ? WHERE id = ?",
        [amount, userId],
      );
      return findById(userId);
    },

    /**
     * Refund a deduction to the balances it came from (e.g. when external AI providers fail
     * and fallback runs). Pass the amounts `deductCredits` returned.
     *
     * @param {string} userId
     * @param {{ dailyUsed: number, bonusUsed: number }} used
     */
    async refundCredits(userId, { dailyUsed, bonusUsed }) {
      await pool.execute(
        `UPDATE users
         SET daily_credits_remaining = daily_credits_remaining + ?,
             bonus_credits = bonus_credits + ?
         WHERE id = ?`,
        [dailyUsed, bonusUsed, userId],
      );
      return findById(userId);
    },
  };
}
