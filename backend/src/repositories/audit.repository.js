import { auditRow } from "../db/mappers.js";

/**
 * @param {import("mysql2/promise").Pool} pool
 */
export function createAuditRepository(pool) {
  return {
    /**
     * @param {{ actorId?: string | null, actorLabel: string, action: string, targetType: string,
     *   targetId?: string | null, detail: string, outcome?: string, ipAddress?: string | null,
     *   userAgent?: string | null, requestId?: string | null }} entry
     */
    async record(entry) {
      await pool.execute(
        `INSERT INTO audit_logs
           (actor_id, actor_label, action, target_type, target_id, detail, outcome,
            ip_address, user_agent, request_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          entry.actorId ?? null,
          entry.actorLabel,
          entry.action,
          entry.targetType,
          entry.targetId ?? null,
          entry.detail,
          entry.outcome ?? "SUCCESS",
          entry.ipAddress ?? null,
          entry.userAgent ?? null,
          entry.requestId ?? null,
        ],
      );
    },

    /**
     * @param {{ page: number, pageSize: number, action?: string }} input
     */
    async list({ page, pageSize, action }) {
      const where = action ? "WHERE action = ?" : "";
      const values = action ? [action] : [];
      const [rows] = await pool.execute(
        `SELECT * FROM audit_logs ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
        [...values, pageSize, (page - 1) * pageSize],
      );
      return rows.map(auditRow);
    },

    /**
     * @param {{ action?: string }} [filters]
     */
    async count(filters = {}) {
      const where = filters.action ? "WHERE action = ?" : "";
      const values = filters.action ? [filters.action] : [];
      const [rows] = await pool.execute(
        `SELECT COUNT(*) AS total FROM audit_logs ${where}`,
        values,
      );
      return Number(rows[0]?.total ?? 0);
    },

    /** @param {string} actorId */
    async listForActor(actorId, limit = 500) {
      const [rows] = await pool.execute(
        "SELECT * FROM audit_logs WHERE actor_id = ? ORDER BY created_at DESC LIMIT ?",
        [actorId, limit],
      );
      return rows.map(auditRow);
    },
  };
}
