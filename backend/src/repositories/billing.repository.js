import { randomUUID } from "node:crypto";

import { FREE_DAILY_CREDITS, nextNairobiMidnight } from "../config/plans.js";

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

    /** @param {string} checkoutId */
    async findCheckoutById(checkoutId) {
      const [rows] = await pool.execute(
        `SELECT user_id, checkout_id, intasend_invoice_id, plan_id, billing_cycle, amount_kes, status, mpesa_receipt, status_message
         FROM payment_transactions
         WHERE checkout_id = ?
         LIMIT 1`,
        [checkoutId],
      );
      if (!rows.length) return null;
      const r = rows[0];
      return {
        userId: r.user_id,
        checkoutId: r.checkout_id,
        invoiceId: r.intasend_invoice_id ?? null,
        plan: r.plan_id,
        billingCycle: r.billing_cycle,
        amountKes: Number(r.amount_kes),
        state: r.status,
        message: r.status_message,
        ...(r.mpesa_receipt ? { receipt: r.mpesa_receipt } : {}),
      };
    },

    /** @param {string} checkoutId @param {string} invoiceId */
    async setCheckoutInvoice(checkoutId, invoiceId) {
      await pool.execute(
        `UPDATE payment_transactions SET intasend_invoice_id = ? WHERE checkout_id = ?`,
        [invoiceId, checkoutId],
      );
    },

    /** Pending checkouts from the last 3 days that IntaSend can be asked about, newest first. */
    async listPendingInvoices() {
      const [rows] = await pool.execute(
        `SELECT checkout_id, intasend_invoice_id, plan_id, amount_kes, status
         FROM payment_transactions
         WHERE status = 'pending'
           AND intasend_invoice_id IS NOT NULL
           AND created_at > NOW(3) - INTERVAL 3 DAY
         ORDER BY created_at DESC
         LIMIT 50`,
      );
      return rows.map((r) => ({
        checkoutId: r.checkout_id,
        invoiceId: r.intasend_invoice_id,
        plan: r.plan_id,
        amountKes: Number(r.amount_kes),
        state: r.status,
      }));
    },

    /** @param {string} checkoutId @param {string} message */
    async failCheckout(checkoutId, message) {
      await pool.execute(
        `UPDATE payment_transactions
         SET status = 'failed', status_message = ?
         WHERE checkout_id = ? AND status = 'pending'`,
        [message, checkoutId],
      );
    },

    /**
     * @param {{
     *   checkoutId: string,
     *   receipt?: string | null,
     *   message: string,
     *   planId: string,
     *   durationDays: number,
     *   dailyCredits: number,
     *   amountKes: number
     * }} entry
     */
    async completeCheckoutAndActivatePlan(entry) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [txRows] = await conn.execute(
          `SELECT user_id, status FROM payment_transactions WHERE checkout_id = ? LIMIT 1 FOR UPDATE`,
          [entry.checkoutId],
        );
        if (!txRows.length) {
          await conn.rollback();
          return null;
        }
        const { user_id: userId, status } = txRows[0];
        if (status === "completed") {
          await conn.commit();
          return { userId, alreadyCompleted: true };
        }

        await conn.execute(
          `UPDATE payment_transactions
           SET status = 'completed', mpesa_receipt = ?, status_message = ?
           WHERE checkout_id = ?`,
          [entry.receipt ?? null, entry.message, entry.checkoutId],
        );

        if (entry.planId === "topup_15" || (entry.bonusCredits ?? 0) > 0) {
          const add = Number(entry.bonusCredits || 15);
          await conn.execute(
            `UPDATE users SET bonus_credits = bonus_credits + ? WHERE id = ?`,
            [add, userId],
          );
          await conn.commit();
          return { userId, bonusCreditsAdded: add, alreadyCompleted: false };
        }

        const [userRows] = await conn.execute(
          `SELECT plan_expires_at FROM users WHERE id = ? LIMIT 1 FOR UPDATE`,
          [userId],
        );
        const nowMs = Date.now();
        const existingExpMs = userRows[0]?.plan_expires_at
          ? new Date(userRows[0].plan_expires_at).getTime()
          : 0;
        const baseMs = Math.max(nowMs, existingExpMs);
        const newExpiresAt = new Date(baseMs + entry.durationDays * 86_400_000);
        const resetAt = nextNairobiMidnight(new Date(nowMs));

        await conn.execute(
          `UPDATE users
           SET plan_tier = ?,
               subscription_tier = ?,
               plan_expires_at = ?,
               daily_credits_remaining = ?,
               credits_reset_at = ?
           WHERE id = ?`,
          [
            entry.planId,
            entry.planId.toUpperCase(),
            newExpiresAt,
            entry.dailyCredits,
            resetAt,
            userId,
          ],
        );

        await conn.execute(
          `UPDATE subscriptions SET status = 'superseded' WHERE user_id = ? AND status = 'active'`,
          [userId],
        );
        await conn.execute(
          `INSERT INTO subscriptions (id, user_id, plan_id, billing_cycle, status, amount_kes, starts_at, expires_at)
           VALUES (?, ?, ?, 'monthly', 'active', ?, NOW(3), ?)`,
          [randomUUID(), userId, entry.planId, entry.amountKes, newExpiresAt],
        );

        await conn.commit();
        return { userId, expiresAt: newExpiresAt.toISOString(), alreadyCompleted: false };
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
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
          `UPDATE users
           SET subscription_tier = 'FREE',
               plan_tier = 'free',
               plan_expires_at = NULL,
               daily_credits_remaining =
                 LEAST(daily_credits_remaining, IF(free_credits_eligible = 0, 0, ?))
           WHERE id = ?`,
          [FREE_DAILY_CREDITS, userId],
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
