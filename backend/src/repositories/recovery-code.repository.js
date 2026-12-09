import { randomUUID } from "node:crypto";

import { recoveryCodeRow } from "../db/mappers.js";

/**
 * @param {import("mysql2/promise").Pool} pool
 */
export function createRecoveryCodeRepository(pool) {
  return {
    /**
     * @param {{ userId: string, codeHash: string }} data
     */
    async create(data) {
      const id = randomUUID();
      await pool.execute(
        "INSERT INTO mfa_recovery_codes (id, user_id, code_hash) VALUES (?, ?, ?)",
        [id, data.userId, data.codeHash],
      );
      return { id, userId: data.userId, codeHash: data.codeHash, usedAt: null };
    },

    /** @param {string} codeHash */
    async findByHash(codeHash) {
      const [rows] = await pool.execute(
        "SELECT * FROM mfa_recovery_codes WHERE code_hash = ? LIMIT 1",
        [codeHash],
      );
      return recoveryCodeRow(rows[0]);
    },

    /**
     * @param {string} id
     * @param {Date} at
     */
    async markUsed(id, at) {
      await pool.execute("UPDATE mfa_recovery_codes SET used_at = ? WHERE id = ?", [at, id]);
    },

    /** @param {string} userId */
    async deleteForUser(userId) {
      await pool.execute("DELETE FROM mfa_recovery_codes WHERE user_id = ?", [userId]);
    },
  };
}
