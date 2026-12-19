import { randomUUID } from "node:crypto";

import {
  BILLING_PLANS,
  getPlanCharge,
  normalizePlanTier,
  PLAN_DAILY_CREDITS,
  PLAN_DURATIONS_DAYS,
  resolvePlanDailyCredits,
} from "../config/plans.js";
import { badRequest, forbidden, notFound } from "../utils/app-error.js";
import { normalizeKenyanPhone } from "../validators/billing.validator.js";

/**
 * @param {{
 *   billingRepo: ReturnType<typeof import("../repositories/billing.repository.js").createBillingRepository>,
 *   aiRepo: ReturnType<typeof import("../repositories/ai.repository.js").createAiRepository>,
 *   adminConsoleRepo?: ReturnType<typeof import("../repositories/admin-console.repository.js").createAdminConsoleRepository>,
 *   config?: import("../config/env.js").AppConfig
 * }} deps
 */
export function createBillingService({ billingRepo, aiRepo, adminConsoleRepo, config }) {
  return {
    getPlans() {
      return BILLING_PLANS;
    },

    /** @param {any} user */
    async getSubscriptionStatus(user) {
      const [activeSub, usedToday, payments] = await Promise.all([
        billingRepo.getActiveSubscription(user.id),
        aiRepo.getUserQueriesToday(user.id),
        billingRepo.listPayments(user.id),
      ]);

      const dailyLimit = resolvePlanDailyCredits(user);
      const remainingToday =
        dailyLimit === null ? null : Number(user.dailyCreditsRemaining ?? dailyLimit);
      const tier = normalizePlanTier(user.planTier ?? user.subscriptionTier);

      return {
        tier,
        status: activeSub?.status ?? "active",
        billingCycle: activeSub?.billingCycle ?? "monthly",
        expiresAt: user.planExpiresAt ?? activeSub?.expiresAt ?? null,
        cancelledAt: activeSub?.cancelledAt ?? null,
        dailyLimit,
        usedToday,
        remainingToday,
        bonusCredits: Number(user.bonusCredits ?? 0),
        creditsResetAt: user.creditsResetAt ?? null,
        freeCreditsEligible: user.freeCreditsEligible !== false,
        payments,
      };
    },

    /**
     * Initiate an IntaSend M-Pesa STK Push checkout request.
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
      let message =
        "IntaSend M-Pesa STK Push is not yet configured in this environment. No charge was made.";

      if (config?.intasendSecretKey && config?.intasendPublishableKey) {
        const baseUrl = config.intasendTestMode
          ? "https://sandbox.intasend.com"
          : "https://payment.intasend.com";
        const resp = await fetch(`${baseUrl}/api/v1/payment/mpesa-stk-push/`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.intasendSecretKey}`,
          },
          body: JSON.stringify({
            public_key: config.intasendPublishableKey,
            amount: charge.amountKes,
            phone_number: phoneNumber,
            api_ref: checkoutId,
            email: user.email,
          }),
          signal: AbortSignal.timeout(15_000),
        });
        if (!resp.ok) {
          const errBody = await resp.text().catch(() => "");
          throw badRequest(`M-Pesa STK Push failed to start: ${errBody || resp.statusText}`);
        }
        message = `M-Pesa STK Push sent to +${phoneNumber}. Enter your M-Pesa PIN to complete KES ${charge.amountKes}.`;
      }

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
     * Handle IntaSend payment webhook.
     *
     * @param {any} payload
     */
    async handleIntasendWebhook(payload) {
      if (
        config?.intasendWebhookSecret &&
        payload?.challenge !== config.intasendWebhookSecret
      ) {
        throw forbidden("Invalid IntaSend webhook challenge.");
      }
      const checkoutId = String(payload?.api_ref ?? payload?.invoice_id ?? "").trim();
      if (!checkoutId) throw badRequest("Missing checkout reference.");

      const tx = await billingRepo.findCheckoutById?.(checkoutId);
      if (!tx) throw notFound("Checkout transaction not found.");

      const state = String(payload?.state ?? "").toUpperCase();
      if (state === "COMPLETE") {
        const planId = normalizePlanTier(tx.plan);
        const durationDays = PLAN_DURATIONS_DAYS[planId] ?? 7;
        const dailyCredits = PLAN_DAILY_CREDITS[planId] ?? 25;
        const bonusCredits = planId === "topup_15" ? 15 : 0;
        const receipt = payload?.mpesa_reference ?? payload?.invoice_id ?? null;
        return billingRepo.completeCheckoutAndActivatePlan({
          checkoutId,
          receipt,
          message: `Confirmed M-Pesa payment${receipt ? ` (${receipt})` : ""}.`,
          planId,
          durationDays,
          dailyCredits,
          bonusCredits,
          amountKes: tx.amountKes,
        });
      }

      if (state === "FAILED") {
        const reason = String(payload?.failed_reason ?? "M-Pesa payment was not completed.");
        await billingRepo.failCheckout?.(checkoutId, reason);
        return { checkoutId, status: "failed", reason };
      }

      return { checkoutId, status: "pending" };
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
      return this.getSubscriptionStatus({ ...user, planTier: "free", subscriptionTier: "FREE" });
    },
  };
}
