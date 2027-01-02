/**
 * In-memory billing repository for automated tests.
 *
 * @param {any[]} users
 */
export function createFakeBillingRepo(users) {
  const subscriptions = [];
  const transactions = [];

  return {
    async getActiveSubscription(userId) {
      const now = Date.now();
      return (
        subscriptions.find(
          (s) =>
            s.userId === userId &&
            s.status === "active" &&
            (!s.expiresAt || new Date(s.expiresAt).getTime() > now),
        ) ?? null
      );
    },

    async listPayments(userId) {
      return transactions
        .filter((t) => t.userId === userId)
        .map((t) => ({
          checkoutId: t.checkoutId,
          planId: t.planId,
          billingCycle: t.billingCycle,
          phoneMasked: `${t.phoneNumber.slice(0, 6)}***${t.phoneNumber.slice(-2)}`,
          amountKes: t.amountKes,
          status: t.status,
          receipt: t.receipt,
          message: t.message,
          createdAt: t.createdAt,
        }));
    },

    async createCheckout(entry) {
      transactions.unshift({
        ...entry,
        createdAt: new Date().toISOString(),
      });
    },

    async findCheckout(checkoutId, userId) {
      const t = transactions.find((x) => x.checkoutId === checkoutId && x.userId === userId);
      if (!t) return null;
      return {
        checkoutId: t.checkoutId,
        plan: t.planId,
        billingCycle: t.billingCycle,
        amountKes: t.amountKes,
        state: t.status,
        message: t.message,
        ...(t.receipt ? { receipt: t.receipt } : {}),
      };
    },

    async findCheckoutById(checkoutId) {
      const t = transactions.find((x) => x.checkoutId === checkoutId);
      return t ? { ...t, plan: t.planId, state: t.status, invoiceId: t.invoiceId ?? null } : null;
    },

    async setCheckoutInvoice(checkoutId, invoiceId) {
      const t = transactions.find((x) => x.checkoutId === checkoutId);
      if (t) t.invoiceId = invoiceId;
    },

    async listPendingInvoices() {
      return transactions
        .filter((t) => t.status === "pending" && t.invoiceId)
        .map((t) => ({ ...t, plan: t.planId, state: t.status }));
    },

    async failCheckout(checkoutId, message) {
      const t = transactions.find((x) => x.checkoutId === checkoutId);
      if (t?.status === "pending") Object.assign(t, { status: "failed", message });
    },

    async completeCheckoutAndActivatePlan(entry) {
      const t = transactions.find((x) => x.checkoutId === entry.checkoutId);
      if (!t) return null;
      if (t.status === "completed") return { userId: t.userId, alreadyCompleted: true };
      Object.assign(t, { status: "completed", receipt: entry.receipt, message: entry.message });
      const user = users.find((u) => u.id === t.userId);
      if (entry.bonusCredits > 0) {
        user.bonusCredits = Number(user.bonusCredits ?? 0) + entry.bonusCredits;
      } else {
        user.planTier = entry.planId;
        user.subscriptionTier = entry.planId.toUpperCase();
        user.planExpiresAt = new Date(Date.now() + entry.durationDays * 86_400_000);
        user.dailyCreditsRemaining = entry.dailyCredits;
      }
      return { userId: t.userId, alreadyCompleted: false };
    },

    async cancelSubscription(userId) {
      for (const s of subscriptions) {
        if (s.userId === userId && s.status === "active") {
          s.status = "cancelled";
          s.cancelledAt = new Date().toISOString();
        }
      }
      const user = users.find((u) => u.id === userId);
      if (user) {
        user.subscriptionTier = "FREE";
        user.planTier = "free";
        user.planExpiresAt = null;
        user.dailyCreditsRemaining = Math.min(
          Number(user.dailyCreditsRemaining ?? 0),
          user.freeCreditsEligible === false ? 0 : 4,
        );
      }
    },

    _subscriptions: subscriptions,
    _transactions: transactions,
  };
}
