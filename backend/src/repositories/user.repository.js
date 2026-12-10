import { randomUUID } from "node:crypto";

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

    /**
     * @param {{ email: string, fullName: string, passwordHash: string, status?: string,
     *   language?: string, institutionId?: string | null, studyLevel?: string | null }} data
     */
    async create(data) {
      const id = randomUUID();
      await pool.execute(
        `INSERT INTO users (id, email, password_hash, full_name, role, status, language, institution_id, study_level)
         VALUES (?, ?, ?, ?, 'STUDENT', ?, ?, ?, ?)`,
        [
          id,
          data.email,
          data.passwordHash,
          data.fullName,
          data.status ?? "PENDING",
          data.language ?? "EN",
          data.institutionId ?? null,
          data.studyLevel ?? null,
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
  };
}
