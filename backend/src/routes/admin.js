import { Router } from "express";

import { createAdminConsoleController } from "../controllers/admin-console.controller.js";
import { createAdminController } from "../controllers/admin.controller.js";
import { validate } from "../middleware/validate.js";
import {
  bulkApproveReviewedAnswersSchema,
  createDocumentSchema,
  documentIdParamSchema,
  flagIdParamSchema,
  flagReviewedAnswerSchema,
  institutionIdParamSchema,
  inviteUserSchema,
  redraftReviewedAnswerSchema,
  reviewFlagSchema,
  reviewedAnswerIdParamSchema,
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
import {
  challengeIdParamSchema,
  createConnectChallengeSchema,
  createConnectRoomSchema,
  reportIdParamSchema,
  reviewConnectReportSchema,
  roomIdParamSchema,
  setModeratorSchema,
  updateConnectChallengeSchema,
  updateConnectRoomSchema,
  userIdParamSchema as connectUserIdParamSchema,
} from "../validators/connect.validator.js";
import {
  overridePastPaperSolutionSchema,
  paperIdParamSchema,
} from "../validators/study.validator.js";
import { requestContext } from "../utils/request-context.js";

/**
 * Administrator area. Every admin route requires a signed-in admin whose session passed MFA.
 * Staff triage routes (`/flags`) allow signed-in lecturers and MFA-verified admins.
 *
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   service: ReturnType<typeof import("../services/user.service.js").createUserService>,
 *   consoleService?: ReturnType<typeof import("../services/admin-console.service.js").createAdminConsoleService>,
 *   aiService?: ReturnType<typeof import("../services/ai.service.js").createAiService>
 * }} deps
 */
export function adminRouter({
  auth,
  service,
  consoleService,
  aiService,
  connectService,
  studyService,
}) {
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

  if (studyService) {
    router.put(
      "/past-papers/:id/solution",
      auth.requireAuth,
      auth.requireRole("ADMIN", "LECTURER"),
      requireAdminMfa,
      validate({ params: paperIdParamSchema, body: overridePastPaperSolutionSchema }),
      async (req, res) => {
        res.json({
          data: await studyService.overridePastPaperSolution(req.params.id, req.body.solution),
        });
      },
    );
  }

  if (connectService) {
    router.get("/connect/reports", auth.requireAuth, requireAdminMfa, async (req, res) => {
      res.json({ data: await connectService.adminListReports(req.user) });
    });
    router.patch(
      "/connect/reports/:id",
      auth.requireAuth,
      requireAdminMfa,
      validate({ params: reportIdParamSchema, body: reviewConnectReportSchema }),
      async (req, res) => {
        res.json({
          data: await connectService.adminReviewReport(
            req.user,
            req.params.id,
            req.body,
            requestContext(req),
          ),
        });
      },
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
    router.delete(
      "/documents/:id",
      validate({ params: documentIdParamSchema }),
      consoleController.deleteDocument,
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
    router.get("/payments", consoleController.listPayments);
    router.patch(
      "/institutions/:id",
      validate({ params: institutionIdParamSchema, body: updateInstitutionSchema }),
      consoleController.updateInstitution,
    );
  }

  if (aiService) {
    router.get("/reviewed-answers", async (req, res) => {
      const unitId = typeof req.query.unit === "string" ? req.query.unit : "all";
      const status = typeof req.query.status === "string" ? req.query.status : "all";
      res.json(await aiService.listReviewedAnswers({ unitId, status }));
    });
    router.get("/reviewed-answers/export.csv", async (_req, res) => {
      const csv = await aiService.exportNeedsFixCsv();
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="needs-fix-answers.csv"');
      res.send(csv);
    });
    router.get("/reviewed-answers/export.md", async (req, res) => {
      const unitId = typeof req.query.unit === "string" ? req.query.unit : "all";
      const status = typeof req.query.status === "string" ? req.query.status : "all";
      const md = await aiService.exportReviewedAnswersMarkdown({ unitId, status });
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="reviewed-answers-export.md"');
      res.send(md);
    });
    router.get("/reviewed-answers/export.json", async (req, res) => {
      const unitId = typeof req.query.unit === "string" ? req.query.unit : "all";
      const status = typeof req.query.status === "string" ? req.query.status : "all";
      const data = await aiService.listReviewedAnswers({ unitId, status });
      res.setHeader("Content-Disposition", 'attachment; filename="reviewed-answers-export.json"');
      res.json(data);
    });
    router.post(
      "/reviewed-answers/bulk-approve",
      validate({ body: bulkApproveReviewedAnswersSchema }),
      async (req, res) => {
        res.json(await aiService.bulkApproveReviewedAnswers({ ...req.body, actor: req.user }));
      },
    );
    router.post("/reviewed-answers/bulk-approve/revert", async (_req, res) => {
      res.json(await aiService.revertLastBulkApproval());
    });
    router.post(
      "/reviewed-answers/:id/approve",
      validate({ params: reviewedAnswerIdParamSchema }),
      async (req, res) => {
        res.json({
          item: await aiService.approveReviewedAnswer({ id: req.params.id, actor: req.user }),
        });
      },
    );
    router.post(
      "/reviewed-answers/:id/flag",
      validate({ params: reviewedAnswerIdParamSchema, body: flagReviewedAnswerSchema }),
      async (req, res) => {
        res.json({
          item: await aiService.flagReviewedAnswer({
            id: req.params.id,
            reviewerNote: req.body.reviewerNote,
            doctrineTopic: req.body.doctrineTopic,
            actor: req.user,
          }),
        });
      },
    );
    router.post(
      "/reviewed-answers/:id/redraft",
      validate({ params: reviewedAnswerIdParamSchema, body: redraftReviewedAnswerSchema }),
      async (req, res) => {
        res.json({
          item: await aiService.redraftReviewedAnswer({
            id: req.params.id,
            reviewerNote: req.body.reviewerNote,
          }),
        });
      },
    );
    router.get("/corpus-suggestions", async (_req, res) => {
      res.json({ items: await aiService.listCorpusSuggestions() });
    });
  }

  if (connectService) {
    router.get("/connect/rooms", async (req, res) => {
      res.json({ data: await connectService.adminListRooms(req.user.id) });
    });
    router.post("/connect/rooms", validate({ body: createConnectRoomSchema }), async (req, res) => {
      res.status(201).json({
        data: await connectService.adminCreateRoom(req.user, req.body, requestContext(req)),
      });
    });
    router.patch(
      "/connect/rooms/:roomId",
      validate({ params: roomIdParamSchema, body: updateConnectRoomSchema }),
      async (req, res) => {
        res.json({
          data: await connectService.adminUpdateRoom(
            req.user,
            req.params.roomId,
            req.body,
            requestContext(req),
          ),
        });
      },
    );
    router.get("/connect/challenges", async (req, res) => {
      res.json({ data: await connectService.adminListChallenges(req.user.id) });
    });
    router.post(
      "/connect/challenges",
      validate({ body: createConnectChallengeSchema }),
      async (req, res) => {
        res.status(201).json({
          data: await connectService.adminCreateChallenge(req.user, req.body, requestContext(req)),
        });
      },
    );
    router.patch(
      "/connect/challenges/:id",
      validate({ params: challengeIdParamSchema, body: updateConnectChallengeSchema }),
      async (req, res) => {
        res.json({
          data: await connectService.adminUpdateChallenge(
            req.user,
            req.params.id,
            req.body,
            requestContext(req),
          ),
        });
      },
    );
    router.patch(
      "/connect/moderators/:userId",
      validate({ params: connectUserIdParamSchema, body: setModeratorSchema }),
      async (req, res) => {
        res.json({
          data: await connectService.adminSetModerator(
            req.user,
            req.params.userId,
            req.body.isModerator,
            requestContext(req),
          ),
        });
      },
    );
  }

  return router;
}
