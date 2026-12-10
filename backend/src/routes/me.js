import { Router } from "express";

import { createMeController } from "../controllers/me.controller.js";
import { validate } from "../middleware/validate.js";
import { profileSchema } from "../validators/me.validator.js";

/**
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   service: ReturnType<typeof import("../services/user.service.js").createUserService>
 * }} deps
 */
export function meRouter({ auth, service }) {
  const router = Router();
  const controller = createMeController({ service });

  router.use(auth.requireAuth);

  router.get("/", controller.getProfile);
  router.patch("/", validate({ body: profileSchema }), controller.updateProfile);
  router.get("/export", controller.exportData);
  router.delete("/", controller.requestDeletion);

  return router;
}
