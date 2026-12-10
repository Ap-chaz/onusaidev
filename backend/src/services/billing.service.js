import { randomUUID } from "node:crypto";

import { BILLING_PLANS, getPlanCharge, resolveDailyTutorLimit } from "../config/plans.js";
import { badRequest, notFound } from "../utils/app-error.js";
import { normalizeKenyanPhone } from "../validators/billing.validator.js";

/**
 * @param {{
 *   billingRepo: ReturnType<typeof import("../repositories/billing.repository.js").createBillingRepository>,
 *   aiRepo: ReturnType<typeof import("../repositories/ai.repository.js").createAiRepository>,
 *   adminConsoleRepo?: ReturnType<typeof import("../repositories/admin-console.repository.js").createAdminConsoleRepository>
 * }} deps
 */
export function createBillingService({ billingRepo, aiRepo, adminConsoleRepo }) {
  return {
    getPlans() {
      return BILLING_PLANS;
    },

    /** @param {any} user */
    async getSubscriptionStatus(user) {
      const [activeSub, usedToday, settings, payments] = await Promise.all([
        billingRepo.getActiveSubscription(user.id),
        aiRepo.getUserQueriesToday(user.id),
        adminConsoleRepo
          ? adminConsoleRepo.getUsageSettings()
          : Promise.resolve({ studentDailyLimit: 20, lecturerDailyLimit: 100 }),
        billingRepo.listPayments(user.id),
      ]);

      const dailyLimit = resolveDailyTutorLimit(user, settings);
      const remainingToday = dailyLimit === null ? null : Math.max(0, dailyLimit - usedToday);
      const tier = String(user.subscriptionTier ?? "FREE").toLowerCase();

      return {
        tier,
        status: activeSub?.status ?? (tier === "free" ? "active" : "active"),
        billingCycle: activeSub?.billingCycle ?? "monthly",
        expiresAt: activeSub?.expiresAt ?? null,
        cancelledAt: activeSub?.cancelledAt ?? null,
        dailyLimit,
        usedToday,
        remainingToday,
        payments,
      };
    },

    /**
     * Record a pending M-Pesa STK checkout request.
     * Never marks a payment as confirmed without verified Daraja provider confirmation.
     *
     * @param {any} user
     * @param {{ phone: string, plan: string, billingCycle?: "monthly" | "exam_season" }} input
     */
    async initiateStkCheckout(user, input) {
      const phoneNumber = normalizeKenyanPhone(input.phone);
      if (!phoneNumber) {
        throw badRequest("Enter a valid Kenyan mobile number (e.g. 07XX XXX XXX).");
      }
      const charge = getPlanCharge(input.plan, input.billingCycle);
      if (!charge) {
        throw badRequest("Selected plan cannot be billed through M-Pesa checkout.");
      }

      const checkoutId = `ws_CO_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const message =
        "Safaricom Daraja STK Push is not yet configured in this environment. No charge was made.";

      await billingRepo.createCheckout({
        userId: user.id,
        checkoutId,
        planId: charge.plan.id,
        billingCycle: charge.cycle,
        phoneNumber,
        amountKes: charge.amountKes,
        status: "pending",
        message,
      });

      return {
        checkoutId,
        state: "pending",
        plan: charge.plan.id,
        billingCycle: charge.cycle,
        amountKes: charge.amountKes,
        message,
      };
    },

    /**
     * @param {any} user
     * @param {string} checkoutId
     */
    async getStkStatus(user, checkoutId) {
      const tx = await billingRepo.findCheckout(checkoutId, user.id);
      if (!tx) throw notFound("Checkout session not found.");
      return tx;
    },

    /** @param {any} user */
    async cancelSubscription(user) {
      await billingRepo.cancelSubscription(user.id);
      return this.getSubscriptionStatus({ ...user, subscriptionTier: "FREE" });
    },
  };
}
