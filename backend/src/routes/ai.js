import { Router } from "express";

import { createAiController } from "../controllers/ai.controller.js";
import { isProblemQuestion } from "../integrations/problem-pipeline.js";
import { createRateLimiter, userRateLimitMiddleware } from "../middleware/rate-limit.js";
import { createTutorAttachmentMiddleware } from "../middleware/upload.js";
import { validate } from "../middleware/validate.js";
import {
  askTutorSchema,
  chatIdParamSchema,
  flagAnswerSchema,
  messageIdParamSchema,
  mootSessionIdParamSchema,
  startMootSchema,
  submitMootRoundSchema,
} from "../validators/ai.validator.js";

/**
 * Legal AI Foundation & Solo Moot Court router (mounted at `/api`).
 * Attaches `auth.requireAuth` per route so unknown `/api/*` paths still 404.
 *
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   aiService: ReturnType<typeof import("../services/ai.service.js").createAiService>,
 *   credits?: ReturnType<typeof import("../middleware/credits.js").createCreditsMiddleware>
 * }} deps
 */
export function aiRouter({ auth, aiService, credits }) {
  const router = Router();
  const controller = createAiController({ aiService });
  const reqAuth = auth.requireAuth;
  const reqCredits = credits?.requireCredits ?? (() => (_req, _res, next) => next());
  const chatBurst = userRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, max: 12 }),
    "chat",
  );
  const tutorAttachmentUpload = createTutorAttachmentMiddleware();
  const mootBurst = userRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, max: 10 }),
    "moot",
  );

  router.get("/chats", reqAuth, controller.listChats);
  router.get("/chats/:id", reqAuth, validate({ params: chatIdParamSchema }), controller.getChat);
  router.delete(
    "/chats/:id",
    reqAuth,
    validate({ params: chatIdParamSchema }),
    controller.deleteChat,
  );
  router.post(
    "/chat/ask",
    reqAuth,
    chatBurst,
    tutorAttachmentUpload,
    validate({ body: askTutorSchema }),
    reqCredits(
      (req) => (req.file || isProblemQuestion(req.body?.question, req.body?.mode) ? 3 : 1),
      { deferDeduction: true },
    ),
    controller.askTutor,
  );
  router.post(
    "/chat/ask/stream",
    reqAuth,
    chatBurst,
    tutorAttachmentUpload,
    validate({ body: askTutorSchema }),
    reqCredits(
      (req) => (req.file || isProblemQuestion(req.body?.question, req.body?.mode) ? 3 : 1),
      { deferDeduction: true },
    ),
    controller.askTutorStream,
  );
  router.post(
    "/chats/:messageId/flag",
    reqAuth,
    validate({ params: messageIdParamSchema, body: flagAnswerSchema }),
    controller.flagAnswer,
  );

  router.get("/moot/sessions", reqAuth, controller.listMootSessions);
  router.post("/moot/sessions", reqAuth, validate({ body: startMootSchema }), controller.startMoot);
  router.post(
    "/moot/sessions/:id/rounds",
    reqAuth,
    mootBurst,
    validate({ params: mootSessionIdParamSchema, body: submitMootRoundSchema }),
    reqCredits(3),
    controller.submitMootRound,
  );
  router.delete(
    "/moot/sessions/:id",
    reqAuth,
    validate({ params: mootSessionIdParamSchema }),
    controller.deleteMootSession,
  );

  return router;
}
