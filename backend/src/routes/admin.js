import { Router } from "express";
import { z } from "zod";

import { validate } from "../middleware/validate.js";

const listUsersQuery = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    role: z.enum(["STUDENT", "LECTURER", "ADMIN"]).optional(),
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED"]).optional(),
    q: z.string().trim().min(1).max(191).optional(),
  })
  .strict();

const updateUserSchema = z
  .object({
    role: z.enum(["STUDENT", "LECTURER", "ADMIN"]).optional(),
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED"]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field.");

const auditQuery = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    action: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

/**
 * Administrator area. Every route requires a signed-in admin whose session passed MFA.
 *
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   service: ReturnType<typeof import("../services/user.service.js").createUserService>
 * }} deps
 */
export function adminRouter({ auth, service }) {
  const router = Router();

  router.use(auth.requireAuth, auth.requireRole("ADMIN"), auth.requireMfaVerified);

  const context = (req) => ({
    ip: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
    requestId: typeof req.id === "string" ? req.id : null,
  });

  router.get("/users", validate({ query: listUsersQuery }), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const result = await service.listUsers(req.validatedQuery);
    res.status(200).json(result);
  });

  router.patch(
    "/users/:id",
    validate({ params: z.object({ id: z.string().min(1).max(64) }).strict(), body: updateUserSchema }),
    async (req, res) => {
      const result = await service.updateUser(
        { actor: req.user, id: req.params.id, patch: req.body },
        context(req),
      );
      res.status(200).json(result);
    },
  );

  router.get("/audit", validate({ query: auditQuery }), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const result = await service.listAudit(req.validatedQuery);
    res.status(200).json(result);
  });

  return router;
}
