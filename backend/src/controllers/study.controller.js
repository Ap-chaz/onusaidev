import { hasOfflinePackAccess } from "../config/plans.js";
import { buildInsufficientCreditsPayload } from "../middleware/credits.js";
import { forbidden } from "../utils/app-error.js";

/**
 * HTTP handlers for Student Study Modules (briefs, citation graph, bookmarks,
 * notes, offline packs, quizzes, past papers, deterministic IRAC, flashcards,
 * revision progress, and study groups).
 *
 * @param {{
 *   studyService: ReturnType<typeof import("../services/study.service.js").createStudyService>
 * }} deps
 */
export function createStudyController({ studyService }) {
  return {
    /** @type {import("express").RequestHandler} */
    async listUnits(_req, res) {
      res.json({ data: await studyService.listUnits() });
    },

    /** @type {import("express").RequestHandler} */
    async listBriefs(_req, res) {
      res.json({ data: await studyService.listBriefs() });
    },

    /** @type {import("express").RequestHandler} */
    async getBrief(req, res) {
      res.json({ data: await studyService.getBrief(req.params.id) });
    },

    /** @type {import("express").RequestHandler} */
    async markBriefStudied(req, res) {
      await studyService.markBriefStudied(req.user.id, req.params.id);
      res.json({ ok: true });
    },

    /** @type {import("express").RequestHandler} */
    async getCitationGraph(req, res) {
      res.json({ data: await studyService.getCitationGraph(req.params.id) });
    },

    /** @type {import("express").RequestHandler} */
    async listMootProblems(_req, res) {
      res.json({ data: await studyService.listMootProblems() });
    },

    /** @type {import("express").RequestHandler} */
    async getSavedLibrary(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await studyService.getSavedLibrary(req.user.id) });
    },

    /** @type {import("express").RequestHandler} */
    async toggleBookmark(req, res) {
      res.json({ data: await studyService.toggleBookmark(req.user.id, req.params.sourceId) });
    },

    /** @type {import("express").RequestHandler} */
    async toggleOfflineSource(req, res) {
      res.json({ data: await studyService.toggleOfflineSource(req.user.id, req.params.sourceId) });
    },

    /** @type {import("express").RequestHandler} */
    async addNote(req, res) {
      const note = await studyService.addNote(req.user.id, req.body.targetId, req.body.body);
      res.status(201).json({ data: note });
    },

    /** @type {import("express").RequestHandler} */
    async noteFromAnswer(req, res) {
      const note = await studyService.createNoteFromAnswer(req.user, req.body);
      res.status(201).json({ data: note });
    },

    /** @type {import("express").RequestHandler} */
    async deleteNote(req, res) {
      await studyService.deleteNote(req.user.id, req.params.id);
      res.status(204).end();
    },

    /** @type {import("express").RequestHandler} */
    async downloadOfflinePack(req, res) {
      if (!hasOfflinePackAccess(req.user)) {
        throw forbidden("Offline study packs require a Student or Exam Pass plan.");
      }
      res.json({ data: await studyService.downloadOfflinePack(req.user.id, req.params.unitId) });
    },

    /** @type {import("express").RequestHandler} */
    async removeOfflinePack(req, res) {
      await studyService.removeOfflinePack(req.user.id, req.params.unitId);
      res.status(204).end();
    },

    /** @type {import("express").RequestHandler} */
    async getQuiz(req, res) {
      res.json({ data: await studyService.getQuiz(req.validatedQuery.unit) });
    },

    /** @type {import("express").RequestHandler} */
    async submitQuiz(req, res) {
      res.json({ data: await studyService.submitQuiz(req.user.id, req.body) });
    },

    /** @type {import("express").RequestHandler} */
    async getPastPapers(_req, res) {
      res.json({ data: await studyService.getPastPapers() });
    },

    /** @type {import("express").RequestHandler} */
    async solvePastPaper(req, res) {
      const result = await studyService.solvePastPaper(req.user, req.params.id, {
        creditDeduction: req.creditDeduction,
      });
      if (result.insufficientCredits) {
        res.status(402).json(buildInsufficientCreditsPayload(result.user ?? req.user, 3));
        return;
      }
      if (result.updatedUser) {
        req.user = result.updatedUser;
      }
      const { updatedUser: _ignored, ...payload } = result;
      res.json({ data: payload });
    },

    /** @type {import("express").RequestHandler} */
    async reviewIrac(req, res) {
      res.json({ data: await studyService.reviewIrac(req.user.id, req.body) });
    },

    /** @type {import("express").RequestHandler} */
    async getIracAttempts(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await studyService.listIracAttempts(req.user.id) });
    },

    /** @type {import("express").RequestHandler} */
    async deleteIracAttempt(req, res) {
      await studyService.deleteIracAttempt(req.user.id, req.params.id);
      res.status(204).end();
    },

    /** @type {import("express").RequestHandler} */
    async getFlashcards(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await studyService.getFlashcards(req.user.id) });
    },

    /** @type {import("express").RequestHandler} */
    async rateFlashcard(req, res) {
      res.json({
        data: await studyService.rateFlashcard(req.user.id, req.params.id, req.body.rating),
      });
    },

    /** @type {import("express").RequestHandler} */
    async createFlashcard(req, res) {
      res.status(201).json({ data: await studyService.createFlashcard(req.user.id, req.body) });
    },

    /** @type {import("express").RequestHandler} */
    async flashcardsFromAnswer(req, res) {
      res.json({ data: await studyService.createFlashcardsFromAnswer(req.user.id, req.body) });
    },

    /** @type {import("express").RequestHandler} */
    async flashcardsFromBrief(req, res) {
      res.json({
        data: await studyService.createFlashcardsFromBrief(req.user.id, req.body.briefId),
      });
    },

    /** @type {import("express").RequestHandler} */
    async getProgress(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await studyService.getProgress(req.user.id) });
    },

    /** @type {import("express").RequestHandler} */
    async getGroups(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await studyService.getGroups(req.user.id) });
    },

    /** @type {import("express").RequestHandler} */
    async createGroup(req, res) {
      res.status(201).json({ data: await studyService.createGroup(req.user.id, req.body) });
    },

    /** @type {import("express").RequestHandler} */
    async joinGroup(req, res) {
      res.json({ data: await studyService.joinGroup(req.user.id, req.body.code) });
    },

    /** @type {import("express").RequestHandler} */
    async leaveGroup(req, res) {
      await studyService.leaveGroup(req.user.id, req.params.groupId);
      res.status(204).end();
    },

    /** @type {import("express").RequestHandler} */
    async deleteGroup(req, res) {
      await studyService.deleteGroup(req.user.id, req.params.groupId);
      res.status(204).end();
    },

    /** @type {import("express").RequestHandler} */
    async transferGroupOwnership(req, res) {
      res.json({
        data: await studyService.transferGroupOwnership(
          req.user.id,
          req.params.groupId,
          req.body.memberId,
        ),
      });
    },

    /** @type {import("express").RequestHandler} */
    async toggleGroupReading(req, res) {
      res.json({
        data: await studyService.toggleGroupReading(
          req.user.id,
          req.params.groupId,
          req.params.itemId,
        ),
      });
    },

    /** @type {import("express").RequestHandler} */
    async addGroupReading(req, res) {
      res.status(201).json({
        data: await studyService.addGroupReading(req.user.id, req.params.groupId, req.body.title),
      });
    },

    /** @type {import("express").RequestHandler} */
    async addGroupNote(req, res) {
      res.status(201).json({
        data: await studyService.addGroupNote(req.user, req.params.groupId, req.body),
      });
    },

    /** @type {import("express").RequestHandler} */
    async postGroupMessage(req, res) {
      res.status(201).json({
        data: await studyService.postGroupMessage(req.user, req.params.groupId, req.body),
      });
    },

    /** @type {import("express").RequestHandler} */
    async addGroupCard(req, res) {
      res.status(201).json({
        data: await studyService.addGroupCard(req.user.id, req.params.groupId, req.body),
      });
    },

    /** @type {import("express").RequestHandler} */
    async reviewGroupCard(req, res) {
      res.json({
        data: await studyService.reviewGroupCard(
          req.user.id,
          req.params.groupId,
          req.params.cardId,
          req.body.correct,
        ),
      });
    },

    /** @type {import("express").RequestHandler} */
    async startGroupMoot(req, res) {
      res.status(201).json({
        data: await studyService.startGroupMoot(
          req.user.id,
          req.params.groupId,
          req.body.problemId,
        ),
      });
    },

    /** @type {import("express").RequestHandler} */
    async setGroupMootSeat(req, res) {
      res.json({
        data: await studyService.setGroupMootSeat(
          req.user.id,
          req.params.groupId,
          req.params.mootId,
          req.body,
        ),
      });
    },

    /** @type {import("express").RequestHandler} */
    async beginGroupMoot(req, res) {
      res.json({
        data: await studyService.beginGroupMoot(req.user.id, req.params.groupId, req.params.mootId),
      });
    },

    /** @type {import("express").RequestHandler} */
    async closeGroupMoot(req, res) {
      res.json({
        data: await studyService.closeGroupMoot(
          req.user.id,
          req.params.groupId,
          req.params.mootId,
          req.body,
        ),
      });
    },

    /** @type {import("express").RequestHandler} */
    async submitGroupMootTurn(req, res) {
      res.status(201).json({
        data: await studyService.submitGroupMootTurn(
          req.user.id,
          req.params.groupId,
          req.params.mootId,
          req.body,
        ),
      });
    },

    /** @type {import("express").RequestHandler} */
    async submitGroupMootVerdict(req, res) {
      res.json({
        data: await studyService.submitGroupMootVerdict(
          req.user.id,
          req.params.groupId,
          req.params.mootId,
          req.body,
        ),
      });
    },
  };
}
