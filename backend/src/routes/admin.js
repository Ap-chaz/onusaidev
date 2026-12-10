import { Router } from "express";

import { createAdminConsoleController } from "../controllers/admin-console.controller.js";
import { createAdminController } from "../controllers/admin.controller.js";
import { validate } from "../middleware/validate.js";
import {
  createDocumentSchema,
  documentIdParamSchema,
  flagIdParamSchema,
  institutionIdParamSchema,
  inviteUserSchema,
  reviewFlagSchema,
  updateDocumentSchema,
  updateInstitutionSchema,
  updateUsageSettingsSchema,
} from "../validators/admin-console.validator.js";
import {
  auditQuery,
  listUsersQuery,
  updateUserSchema,
  userIdParamSchema,
} from "../validators/admin.validator.js";

/**
 * Administrator area. Every admin route requires a signed-in admin whose session passed MFA.
 * Staff triage routes (`/flags`) allow signed-in lecturers and MFA-verified admins.
 *
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   service: ReturnType<typeof import("../services/user.service.js").createUserService>,
 *   consoleService?: ReturnType<typeof import("../services/admin-console.service.js").createAdminConsoleService>
 * }} deps
 */
export function adminRouter({ auth, service, consoleService }) {
  const router = Router();
  const controller = createAdminController({ service });
  const consoleController = consoleService
    ? createAdminConsoleController({ consoleService })
    : null;

  /**
   * Enforce MFA on admin sessions while allowing lecturer sessions onto staff triage.
   * @type {import("express").RequestHandler}
   */
  const requireAdminMfa = (req, res, next) => {
    if (req.user?.role === "ADMIN") {
      return auth.requireMfaVerified(req, res, next);
    }
    return next();
  };

  if (consoleController) {
    router.get(
      "/flags",
      auth.requireAuth,
      auth.requireRole("ADMIN", "LECTURER"),
      requireAdminMfa,
      consoleController.listFlags,
    );
    router.get(
      "/flags/assignees",
      auth.requireAuth,
      auth.requireRole("ADMIN", "LECTURER"),
      requireAdminMfa,
      consoleController.listFlagAssignees,
    );
    router.patch(
      "/flags/:id",
      auth.requireAuth,
      auth.requireRole("ADMIN", "LECTURER"),
      requireAdminMfa,
      validate({ params: flagIdParamSchema, body: reviewFlagSchema }),
      consoleController.reviewFlag,
    );
  }

  router.use(auth.requireAuth, auth.requireRole("ADMIN"), auth.requireMfaVerified);

  router.get("/users", validate({ query: listUsersQuery }), controller.listUsers);
  router.patch(
    "/users/:id",
    validate({ params: userIdParamSchema, body: updateUserSchema }),
    controller.updateUser,
  );
  router.get("/audit", validate({ query: auditQuery }), controller.listAudit);

  if (consoleController) {
    router.post("/users", validate({ body: inviteUserSchema }), consoleController.inviteUser);

    router.get("/documents", consoleController.listDocuments);
    router.post(
      "/documents",
      validate({ body: createDocumentSchema }),
      consoleController.addDocument,
    );
    router.patch(
      "/documents/:id",
      validate({ params: documentIdParamSchema, body: updateDocumentSchema }),
      consoleController.updateDocument,
    );

    router.get("/sync-log", consoleController.listSyncLogs);

    router.get("/eval", consoleController.getLatestEval);
    router.post("/eval/run", consoleController.runEval);
    router.get("/eval/history", consoleController.getEvalHistory);

    router.get("/usage", consoleController.getUsage);
    router.get("/usage/settings", consoleController.getUsageSettings);
    router.patch(
      "/usage/settings",
      validate({ body: updateUsageSettingsSchema }),
      consoleController.updateUsageSettings,
    );

    router.get("/institutions", consoleController.listInstitutions);
    router.patch(
      "/institutions/:id",
      validate({ params: institutionIdParamSchema, body: updateInstitutionSchema }),
      consoleController.updateInstitution,
    );
  }

  return router;
}
