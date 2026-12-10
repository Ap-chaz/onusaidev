import { Router } from "express";

import { createHealthController } from "../controllers/health.controller.js";

/**
 * Health and version endpoints.
 *
 * @param {{ config: import("../config/env.js").AppConfig, checkDatabase: () => Promise<void> }} deps
 */
export function healthRouter({ config, checkDatabase }) {
  const router = Router();
  const controller = createHealthController({ config, checkDatabase });

  router.get("/healthz", controller.healthz);
  router.get("/readyz", controller.readyz);
  router.get("/api/version", controller.version);

  return router;
}
