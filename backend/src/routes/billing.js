import { Router } from "express";

import { createBillingController } from "../controllers/billing.controller.js";
import { validate } from "../middleware/validate.js";
import { checkoutIdParamSchema, stkCheckoutSchema } from "../validators/billing.validator.js";

/**
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   service: ReturnType<typeof import("../services/billing.service.js").createBillingService>
 * }} deps
 */
export function billingRouter({ auth, service }) {
  const router = Router();
  const controller = createBillingController({ service });

  router.get("/plans", controller.getPlans);
  router.get("/subscription", auth.requireAuth, controller.getSubscription);
  router.post("/mpesa/stk", auth.requireAuth, validate({ body: stkCheckoutSchema }), controller.initiateStk);
  router.get(
    "/mpesa/stk/:checkoutId",
    auth.requireAuth,
    validate({ params: checkoutIdParamSchema }),
    controller.getStkStatus,
  );
  router.post("/cancel", auth.requireAuth, controller.cancelSubscription);
  router.post("/intasend/webhook", controller.intasendWebhook);

  return router;
}
