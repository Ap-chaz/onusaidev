import { Router } from "express";

import { createStudyController } from "../controllers/study.controller.js";
import { createRateLimiter, userRateLimitMiddleware } from "../middleware/rate-limit.js";
import { validate } from "../middleware/validate.js";
import {
  addGroupCardSchema,
  addGroupNoteSchema,
  addGroupReadingSchema,
  addNoteSchema,
  briefIdParamSchema,
  closeGroupMootSchema,
  createFlashcardSchema,
  createGroupSchema,
  flashcardIdParamSchema,
  flashcardsFromAnswerSchema,
  flashcardsFromBriefSchema,
  noteFromAnswerSchema,
  graphIdParamSchema,
  groupCardParamSchema,
  groupIdParamSchema,
  groupMootParamSchema,
  groupReadingParamSchema,
  joinGroupSchema,
  noteIdParamSchema,
  paperIdParamSchema,
  postGroupMessageSchema,
  quizQuerySchema,
  rateFlashcardSchema,
  reviewGroupCardSchema,
  reviewIracSchema,
  setGroupMootSeatSchema,
  sourceIdParamSchema,
  startGroupMootSchema,
  submitGroupMootTurnSchema,
  submitGroupMootVerdictSchema,
  submitQuizSchema,
  transferGroupOwnerSchema,
  unitIdParamSchema,
} from "../validators/study.validator.js";

/**
 * Student Study Modules router (mounted at `/api`).
 * Auth middleware is attached per-route instead of via a blanket `router.use`, so unknown
 * `/api/*` paths fall through cleanly to `notFoundHandler` with 404.
 *
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   studyService: ReturnType<typeof import("../services/study.service.js").createStudyService>,
 *   credits?: ReturnType<typeof import("../middleware/credits.js").createCreditsMiddleware>
 * }} deps
 */
export function studyRouter({ auth, studyService, credits }) {
  const router = Router();
  const controller = createStudyController({ studyService });
  const reqAuth = auth.requireAuth;
  const reqCredits = credits?.requireCredits ?? (() => (_req, _res, next) => next());
  const iracBurst = userRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, max: 8 }),
    "irac",
  );
  const quizBurst = userRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, max: 20 }),
    "quiz",
  );

  // Reference curriculum, case briefs & citation graph
  router.get("/units", reqAuth, controller.listUnits);
  router.post(
    "/units/:unitId/offline-pack",
    reqAuth,
    validate({ params: unitIdParamSchema }),
    controller.downloadOfflinePack,
  );
  router.delete(
    "/units/:unitId/offline-pack",
    reqAuth,
    validate({ params: unitIdParamSchema }),
    controller.removeOfflinePack,
  );

  router.get("/briefs", reqAuth, controller.listBriefs);
  router.get("/briefs/:id", reqAuth, validate({ params: briefIdParamSchema }), controller.getBrief);
  router.post(
    "/briefs/:id/studied",
    reqAuth,
    validate({ params: briefIdParamSchema }),
    controller.markBriefStudied,
  );
  router.get(
    "/graph/:id",
    reqAuth,
    validate({ params: graphIdParamSchema }),
    controller.getCitationGraph,
  );
  router.get("/moot/problems", reqAuth, controller.listMootProblems);

  // Personal saved library, bookmarks, offline sources & notes
  router.get("/library", reqAuth, controller.getSavedLibrary);
  router.put(
    "/library/bookmarks/:sourceId",
    reqAuth,
    validate({ params: sourceIdParamSchema }),
    controller.toggleBookmark,
  );
  router.put(
    "/library/offline/:sourceId",
    reqAuth,
    validate({ params: sourceIdParamSchema }),
    controller.toggleOfflineSource,
  );
  router.post("/library/notes", reqAuth, validate({ body: addNoteSchema }), controller.addNote);
  router.post(
    "/library/notes/from-answer",
    reqAuth,
    validate({ body: noteFromAnswerSchema }),
    controller.noteFromAnswer,
  );
  router.delete(
    "/library/notes/:id",
    reqAuth,
    validate({ params: noteIdParamSchema }),
    controller.deleteNote,
  );

  // Practice Lab: quizzes, past papers & deterministic IRAC review
  router.get("/quizzes", reqAuth, validate({ query: quizQuerySchema }), controller.getQuiz);
  router.post(
    "/quizzes/submit",
    reqAuth,
    quizBurst,
    validate({ body: submitQuizSchema }),
    reqCredits((req) => (req.body?.answerText ? 1 : 0)),
    controller.submitQuiz,
  );
  router.get("/past-papers", reqAuth, controller.getPastPapers);
  router.post(
    "/past-papers/:id/solve",
    reqAuth,
    iracBurst,
    validate({ params: paperIdParamSchema }),
    reqCredits(3, { deferDeduction: true }),
    controller.solvePastPaper,
  );
  router.post(
    "/irac/review",
    reqAuth,
    iracBurst,
    validate({ body: reviewIracSchema }),
    reqCredits(3),
    controller.reviewIrac,
  );
  router.get("/irac/attempts", reqAuth, controller.getIracAttempts);
  router.delete(
    "/irac/attempts/:id",
    reqAuth,
    validate({ params: noteIdParamSchema }),
    controller.deleteIracAttempt,
  );

  // Revision & Flashcards
  router.get("/flashcards", reqAuth, controller.getFlashcards);
  router.post(
    "/flashcards",
    reqAuth,
    validate({ body: createFlashcardSchema }),
    controller.createFlashcard,
  );
  router.post(
    "/flashcards/:id/rate",
    reqAuth,
    validate({ params: flashcardIdParamSchema, body: rateFlashcardSchema }),
    controller.rateFlashcard,
  );
  router.post(
    "/flashcards/from-answer",
    reqAuth,
    validate({ body: flashcardsFromAnswerSchema }),
    controller.flashcardsFromAnswer,
  );
  router.post(
    "/flashcards/from-brief",
    reqAuth,
    validate({ body: flashcardsFromBriefSchema }),
    controller.flashcardsFromBrief,
  );
  router.get("/revision/progress", reqAuth, controller.getProgress);

  // Collaborative Study Groups
  router.get("/groups", reqAuth, controller.getGroups);
  router.post("/groups", reqAuth, validate({ body: createGroupSchema }), controller.createGroup);
  router.post("/groups/join", reqAuth, validate({ body: joinGroupSchema }), controller.joinGroup);
  router.post(
    "/groups/:groupId/leave",
    reqAuth,
    validate({ params: groupIdParamSchema }),
    controller.leaveGroup,
  );
  router.delete(
    "/groups/:groupId",
    reqAuth,
    validate({ params: groupIdParamSchema }),
    controller.deleteGroup,
  );
  router.post(
    "/groups/:groupId/transfer-owner",
    reqAuth,
    validate({ params: groupIdParamSchema, body: transferGroupOwnerSchema }),
    controller.transferGroupOwnership,
  );
  router.put(
    "/groups/:groupId/reading/:itemId",
    reqAuth,
    validate({ params: groupReadingParamSchema }),
    controller.toggleGroupReading,
  );
  router.post(
    "/groups/:groupId/reading",
    reqAuth,
    validate({ params: groupIdParamSchema, body: addGroupReadingSchema }),
    controller.addGroupReading,
  );
  router.post(
    "/groups/:groupId/notes",
    reqAuth,
    validate({ params: groupIdParamSchema, body: addGroupNoteSchema }),
    controller.addGroupNote,
  );
  router.post(
    "/groups/:groupId/messages",
    reqAuth,
    validate({ params: groupIdParamSchema, body: postGroupMessageSchema }),
    controller.postGroupMessage,
  );
  router.post(
    "/groups/:groupId/deck",
    reqAuth,
    validate({ params: groupIdParamSchema, body: addGroupCardSchema }),
    controller.addGroupCard,
  );
  router.post(
    "/groups/:groupId/deck/:cardId/review",
    reqAuth,
    validate({ params: groupCardParamSchema, body: reviewGroupCardSchema }),
    controller.reviewGroupCard,
  );
  router.post(
    "/groups/:groupId/moots",
    reqAuth,
    validate({ params: groupIdParamSchema, body: startGroupMootSchema }),
    controller.startGroupMoot,
  );
  router.put(
    "/groups/:groupId/moots/:mootId/seats",
    reqAuth,
    validate({ params: groupMootParamSchema, body: setGroupMootSeatSchema }),
    controller.setGroupMootSeat,
  );
  router.post(
    "/groups/:groupId/moots/:mootId/begin",
    reqAuth,
    validate({ params: groupMootParamSchema }),
    controller.beginGroupMoot,
  );
  router.post(
    "/groups/:groupId/moots/:mootId/close",
    reqAuth,
    validate({ params: groupMootParamSchema, body: closeGroupMootSchema }),
    controller.closeGroupMoot,
  );
  router.post(
    "/groups/:groupId/moots/:mootId/turns",
    reqAuth,
    validate({ params: groupMootParamSchema, body: submitGroupMootTurnSchema }),
    controller.submitGroupMootTurn,
  );
  router.post(
    "/groups/:groupId/moots/:mootId/verdict",
    reqAuth,
    validate({ params: groupMootParamSchema, body: submitGroupMootVerdictSchema }),
    controller.submitGroupMootVerdict,
  );

  return router;
}
