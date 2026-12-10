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

    async cancelSubscription(userId) {
      for (const s of subscriptions) {
        if (s.userId === userId && s.status === "active") {
          s.status = "cancelled";
          s.cancelledAt = new Date().toISOString();
        }
      }
      const user = users.find((u) => u.id === userId);
      if (user) user.subscriptionTier = "FREE";
    },

    _subscriptions: subscriptions,
    _transactions: transactions,
  };
}
