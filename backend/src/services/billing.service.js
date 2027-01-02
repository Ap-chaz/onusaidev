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
import { safeEqual } from "../utils/crypto.js";
import { normalizeKenyanPhone } from "../validators/billing.validator.js";

/**
 * @param {{
 *   billingRepo: ReturnType<typeof import("../repositories/billing.repository.js").createBillingRepository>,
 *   aiRepo: ReturnType<typeof import("../repositories/ai.repository.js").createAiRepository>,
 *   adminConsoleRepo?: ReturnType<typeof import("../repositories/admin-console.repository.js").createAdminConsoleRepository>,
 *   config?: import("../config/env.js").AppConfig,
 *   logger?: import("pino").Logger
 * }} deps
 */
export function createBillingService({ billingRepo, aiRepo, adminConsoleRepo, config, logger }) {
  const intasendBaseUrl = config?.intasendTestMode
    ? "https://sandbox.intasend.com"
    : "https://payment.intasend.com";

  /**
   * Apply an IntaSend invoice state to our checkout record. Callers must already trust `invoice`:
   * it comes from a webhook with a valid challenge, or from IntaSend's own status API.
   *
   * @param {any} tx
   * @param {any} invoice
   */
  async function applyInvoiceState(tx, invoice) {
    const { checkoutId } = tx;
    const state = String(invoice?.state ?? "").toUpperCase();

    if (state === "COMPLETE") {
      const planId = normalizePlanTier(tx.plan);
      const durationDays = PLAN_DURATIONS_DAYS[planId] ?? 7;
      const dailyCredits = PLAN_DAILY_CREDITS[planId] ?? 25;
      const bonusCredits = planId === "topup_15" ? 15 : 0;
      const receipt = invoice?.mpesa_reference ?? invoice?.invoice_id ?? null;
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

    if (state === "FAILED" || state === "CANCELED") {
      const reason = String(invoice?.failed_reason ?? "M-Pesa payment was not completed.").slice(0, 255);
      await billingRepo.failCheckout(checkoutId, reason);
      return { checkoutId, status: "failed", reason };
    }

    return { checkoutId, status: "pending" };
  }

  /**
   * Ask IntaSend for the real state of a pending checkout, in case its webhook never arrived.
   *
   * @param {any} tx
   */
  async function reconcileCheckout(tx) {
    if (tx.state !== "pending" || !tx.invoiceId || !config?.intasendSecretKey) return;
    const resp = await fetch(`${intasendBaseUrl}/api/v1/payment/status/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.intasendSecretKey}`,
      },
      body: JSON.stringify({ invoice_id: tx.invoiceId }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!resp.ok) throw new Error(`IntaSend status check failed with HTTP ${resp.status}.`);
    // An unknown invoice is HTTP 200 without an `invoice` key.
    const invoice = (await resp.json())?.invoice;
    if (!invoice) throw new Error("IntaSend does not recognise this invoice.");
    if (invoice.api_ref !== tx.checkoutId) {
      throw new Error("IntaSend invoice does not belong to this checkout.");
    }
    await applyInvoiceState(tx, invoice);
  }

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
      const configured = Boolean(config?.intasendSecretKey && config?.intasendPublishableKey);
      const message = configured
        ? `M-Pesa STK Push sent to +${phoneNumber}. Enter your M-Pesa PIN to complete KES ${charge.amountKes}.`
        : "IntaSend M-Pesa STK Push is not yet configured in this environment. No charge was made.";

      // Recorded before the push is sent, so a fast webhook always finds its checkout.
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

      if (configured) {
        const resp = await fetch(`${intasendBaseUrl}/api/v1/payment/mpesa-stk-push/`, {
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
          await billingRepo.failCheckout(checkoutId, "M-Pesa STK Push failed to start.");
          throw badRequest(`M-Pesa STK Push failed to start: ${errBody || resp.statusText}`);
        }
        // The push is already on the customer's phone: a problem here must not fail the checkout.
        try {
          const invoiceId = (await resp.json())?.invoice?.invoice_id;
          if (!invoiceId) throw new Error("IntaSend response has no invoice_id.");
          await billingRepo.setCheckoutInvoice(checkoutId, String(invoiceId));
        } catch (err) {
          logger?.warn({ err, checkoutId }, "Could not store the IntaSend invoice id");
        }
      }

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
      // The challenge is IntaSend's only proof of origin, so without one nothing can be trusted.
      const secret = config?.intasendWebhookSecret;
      if (!secret || !safeEqual(String(payload?.challenge ?? ""), secret)) {
        throw forbidden("Invalid IntaSend webhook challenge.");
      }
      const checkoutId = String(payload?.api_ref ?? payload?.invoice_id ?? "").trim();
      if (!checkoutId) throw badRequest("Missing checkout reference.");

      const tx = await billingRepo.findCheckoutById?.(checkoutId);
      if (!tx) throw notFound("Checkout transaction not found.");

      return applyInvoiceState(tx, payload);
    },

    /** Check every recent pending payment with IntaSend, so a missed webhook still unlocks the plan. */
    async reconcilePendingCheckouts() {
      if (!config?.intasendSecretKey) return;
      for (const tx of await billingRepo.listPendingInvoices()) {
        try {
          await reconcileCheckout(tx);
        } catch (err) {
          logger?.warn({ err, checkoutId: tx.checkoutId }, "Payment reconciliation failed");
        }
      }
    },

    /**
     * @param {any} user
     * @param {string} checkoutId
     */
    async getStkStatus(user, checkoutId) {
      const tx = await billingRepo.findCheckout(checkoutId, user.id);
      if (!tx) throw notFound("Checkout session not found.");
      if (tx.state !== "pending") return tx;
      const full = await billingRepo.findCheckoutById(checkoutId);
      try {
        await reconcileCheckout(full);
      } catch (err) {
        logger?.warn({ err, checkoutId }, "Payment reconciliation failed");
        return tx;
      }
      return (await billingRepo.findCheckout(checkoutId, user.id)) ?? tx;
    },

    /** @param {any} user */
    async cancelSubscription(user) {
      await billingRepo.cancelSubscription(user.id);
      const freeUser = { ...user, planTier: "free", subscriptionTier: "FREE", planExpiresAt: null };
      const freeLimit = resolvePlanDailyCredits(freeUser);
      if (freeLimit !== null) {
        freeUser.dailyCreditsRemaining = Math.min(
          Number(user.dailyCreditsRemaining ?? freeLimit),
          freeLimit,
        );
      }
      return this.getSubscriptionStatus(freeUser);
    },
  };
}
