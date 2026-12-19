/**
 * @param {{ service: ReturnType<typeof import("../services/billing.service.js").createBillingService> }} deps
 */
export function createBillingController({ service }) {
  return {
    getPlans(_req, res) {
      res.status(200).json({ data: service.getPlans() });
    },

    async getSubscription(req, res) {
      const data = await service.getSubscriptionStatus(req.user);
      res.status(200).json({ data });
    },

    async initiateStk(req, res) {
      const data = await service.initiateStkCheckout(req.user, req.body);
      res.status(201).json({ data });
    },

    async getStkStatus(req, res) {
      const data = await service.getStkStatus(req.user, req.params.checkoutId);
      res.status(200).json({ data });
    },

    async cancelSubscription(req, res) {
      const data = await service.cancelSubscription(req.user);
      res.status(200).json({ data });
    },

    async intasendWebhook(req, res) {
      const data = await service.handleIntasendWebhook(req.body);
      res.status(200).json({ ok: true, data });
    },
  };
}
