import { Router } from "express";
import { z } from "zod";

import { toUserDto } from "../lib/dto.js";
import { validate } from "../middleware/validate.js";

const profileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(160).optional(),
    language: z.enum(["EN", "SW"]).optional(),
    lowDataMode: z.boolean().optional(),
    studyLevel: z.enum(["LLB_1", "LLB_2", "LLB_3", "LLB_4", "KSL_ATP"]).nullable().optional(),
  })
  .strict();

/**
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   service: ReturnType<typeof import("../services/user.service.js").createUserService>
 * }} deps
 */
export function meRouter({ auth, service }) {
  const router = Router();

  router.use(auth.requireAuth);

  const context = (req) => ({
    ip: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
    requestId: typeof req.id === "string" ? req.id : null,
  });

  router.get("/", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ user: toUserDto(req.user) });
  });

  router.patch("/", validate({ body: profileSchema }), async (req, res) => {
    const result = await service.updateProfile({ user: req.user, patch: req.body }, context(req));
    res.status(200).json(result);
  });

  router.get("/export", async (req, res) => {
    const result = await service.exportData({ user: req.user });
    res.setHeader("Content-Disposition", 'attachment; filename="onus-data-export.json"');
    res.status(200).json(result);
  });

  router.delete("/", async (req, res) => {
    const result = await service.requestDeletion({ user: req.user }, context(req));
    res.status(202).json(result);
  });

  return router;
}
