import { randomUUID } from "node:crypto";

import { tokenRow } from "../db/mappers.js";

/** Fixed identifiers, never built from input. */
const TABLES = Object.freeze({
  passwordReset: "password_reset_tokens",
  emailVerification: "email_verification_tokens",
});

/**
 * One repository shape for the two single-use token tables.
 *
 * @param {import("mysql2/promise").Pool} pool
 * @param {"passwordReset" | "emailVerification"} kind
 */
export function createTokenRepository(pool, kind) {
  const table = TABLES[kind];
  if (!table) throw new Error(`Unknown token table: ${kind}`);

  return {
    /**
     * @param {{ userId: string, tokenHash: string, expiresAt: Date }} data
     */
    async create(data) {
      const id = randomUUID();
      await pool.execute(
        `INSERT INTO ${table} (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
        [id, data.userId, data.tokenHash, data.expiresAt],
      );
      return { id, userId: data.userId, tokenHash: data.tokenHash, expiresAt: data.expiresAt, usedAt: null };
    },

    /** @param {string} tokenHash */
    async findByHash(tokenHash) {
      const [rows] = await pool.execute(
        `SELECT * FROM ${table} WHERE token_hash = ? LIMIT 1`,
        [tokenHash],
      );
      return tokenRow(rows[0]);
    },

    /**
     * @param {string} id
     * @param {Date} at
     */
    async markUsed(id, at) {
      await pool.execute(`UPDATE ${table} SET used_at = ? WHERE id = ?`, [at, id]);
    },
  };
}
