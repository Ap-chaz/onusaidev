import { randomUUID } from "node:crypto";

import { sessionRow } from "../db/mappers.js";

const UPDATABLE = Object.freeze({
  lastUsedAt: "last_used_at",
  expiresAt: "expires_at",
  revokedAt: "revoked_at",
  mfaVerifiedAt: "mfa_verified_at",
  ipAddress: "ip_address",
  userAgent: "user_agent",
});

/**
 * @param {import("mysql2/promise").Pool} pool
 */
export function createSessionRepository(pool) {
  /** @param {string} id */
  async function findById(id) {
    const [rows] = await pool.execute("SELECT * FROM sessions WHERE id = ? LIMIT 1", [id]);
    return sessionRow(rows[0]);
  }

  return {
    findById,

    /** @param {string} tokenHash */
    async findByTokenHash(tokenHash) {
      const [rows] = await pool.execute(
        "SELECT * FROM sessions WHERE token_hash = ? LIMIT 1",
        [tokenHash],
      );
      return sessionRow(rows[0]);
    },

    /**
     * @param {{ userId: string, tokenHash: string, ipAddress?: string | null,
     *   userAgent?: string | null, expiresAt: Date, mfaVerifiedAt?: Date | null }} data
     */
    async create(data) {
      const id = randomUUID();
      await pool.execute(
        `INSERT INTO sessions (id, user_id, token_hash, ip_address, user_agent, expires_at, mfa_verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          data.userId,
          data.tokenHash,
          data.ipAddress ?? null,
          data.userAgent ?? null,
          data.expiresAt,
          data.mfaVerifiedAt ?? null,
        ],
      );
      return findById(id);
    },

    /**
     * @param {string} id
     * @param {Record<string, unknown>} patch
     */
    async update(id, patch) {
      const sets = [];
      const values = [];
      for (const [key, column] of Object.entries(UPDATABLE)) {
        if (patch[key] === undefined) continue;
        sets.push(`${column} = ?`);
        values.push(patch[key]);
      }
      if (sets.length > 0) {
        await pool.execute(`UPDATE sessions SET ${sets.join(", ")} WHERE id = ?`, [...values, id]);
      }
      return findById(id);
    },

    /**
     * End every active session for a user. Used on reset, suspend and deletion.
     *
     * @param {string} userId
     * @param {Date} at
     */
    async revokeAllForUser(userId, at) {
      await pool.execute(
        "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL",
        [at, userId],
      );
    },

    /** @param {string} userId */
    async listForUser(userId) {
      const [rows] = await pool.execute(
        "SELECT * FROM sessions WHERE user_id = ? ORDER BY created_at DESC",
        [userId],
      );
      return rows.map(sessionRow);
    },
  };
}
