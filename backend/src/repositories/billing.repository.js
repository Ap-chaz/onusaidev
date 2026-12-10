import { randomUUID } from "node:crypto";

/** @param {Date | string | null | undefined} v */
const toIso = (v) => (v ? (v instanceof Date ? v.toISOString() : new Date(v).toISOString()) : null);

/**
 * @param {import("mysql2/promise").Pool} pool
 */
export function createBillingRepository(pool) {
  return {
    /** @param {string} userId */
    async getActiveSubscription(userId) {
      const [rows] = await pool.execute(
        `SELECT * FROM subscriptions
         WHERE user_id = ? AND status = 'active' AND (expires_at IS NULL OR expires_at > NOW(3))
         ORDER BY created_at DESC LIMIT 1`,
        [userId],
      );
      if (!rows.length) return null;
      const r = rows[0];
      return {
        id: r.id,
        planId: r.plan_id,
        billingCycle: r.billing_cycle,
        status: r.status,
        amountKes: Number(r.amount_kes),
        startsAt: toIso(r.starts_at),
        expiresAt: toIso(r.expires_at),
        cancelledAt: toIso(r.cancelled_at),
      };
    },

    /** @param {string} userId */
    async listPayments(userId) {
      const [rows] = await pool.execute(
        `SELECT checkout_id, plan_id, billing_cycle, phone_number, amount_kes, status, mpesa_receipt, status_message, created_at
         FROM payment_transactions
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 25`,
        [userId],
      );
      return rows.map((r) => ({
        checkoutId: r.checkout_id,
        planId: r.plan_id,
        billingCycle: r.billing_cycle,
        phoneMasked: `${String(r.phone_number).slice(0, 6)}***${String(r.phone_number).slice(-2)}`,
        amountKes: Number(r.amount_kes),
        status: r.status,
        receipt: r.mpesa_receipt ?? undefined,
        message: r.status_message,
        createdAt: toIso(r.created_at),
      }));
    },

    /**
     * @param {{
     *   userId: string,
     *   checkoutId: string,
     *   planId: string,
     *   billingCycle: string,
     *   phoneNumber: string,
     *   amountKes: number,
     *   status: string,
     *   message: string
     * }} entry
     */
    async createCheckout(entry) {
      await pool.execute(
        `INSERT INTO payment_transactions
          (id, user_id, checkout_id, plan_id, billing_cycle, phone_number, amount_kes, provider, status, status_message)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'mpesa', ?, ?)`,
        [
          randomUUID(),
          entry.userId,
          entry.checkoutId,
          entry.planId,
          entry.billingCycle,
          entry.phoneNumber,
          entry.amountKes,
          entry.status,
          entry.message,
        ],
      );
    },

    /** @param {string} checkoutId @param {string} userId */
    async findCheckout(checkoutId, userId) {
      const [rows] = await pool.execute(
        `SELECT checkout_id, plan_id, billing_cycle, amount_kes, status, mpesa_receipt, status_message
         FROM payment_transactions
         WHERE checkout_id = ? AND user_id = ?
         LIMIT 1`,
        [checkoutId, userId],
      );
      if (!rows.length) return null;
      const r = rows[0];
      return {
        checkoutId: r.checkout_id,
        plan: r.plan_id,
        billingCycle: r.billing_cycle,
        amountKes: Number(r.amount_kes),
        state: r.status,
        message: r.status_message,
        ...(r.mpesa_receipt ? { receipt: r.mpesa_receipt } : {}),
      };
    },

    /** @param {string} userId */
    async cancelSubscription(userId) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          `UPDATE subscriptions
           SET status = 'cancelled', cancelled_at = NOW(3)
           WHERE user_id = ? AND status = 'active'`,
          [userId],
        );
        await conn.execute(
          `UPDATE users SET subscription_tier = 'FREE' WHERE id = ?`,
          [userId],
        );
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    },
  };
}
