/**
 * HTTP handlers for Phase 6 Tutor Chat, Answer Flagging, and Solo Moot Court.
 *
 * @param {{
 *   aiService: ReturnType<typeof import("../services/ai.service.js").createAiService>
 * }} deps
 */
export function createAiController({ aiService }) {
  return {
    /** @type {import("express").RequestHandler} */
    async listChats(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await aiService.listChats(req.user.id) });
    },

    /** @type {import("express").RequestHandler} */
    async getChat(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await aiService.getChat(req.params.id, req.user.id) });
    },

    /** @type {import("express").RequestHandler} */
    async deleteChat(req, res) {
      await aiService.deleteChat(req.params.id, req.user.id);
      res.status(204).end();
    },

    /** @type {import("express").RequestHandler} */
    async askTutor(req, res) {
      res.json({ data: await aiService.askTutor(req.user, req.body) });
    },

    /** @type {import("express").RequestHandler} */
    async flagAnswer(req, res) {
      res.status(201).json({
        data: await aiService.flagAnswer(req.user.id, {
          ...req.body,
          messageId: req.params.messageId,
        }),
      });
    },

    /** @type {import("express").RequestHandler} */
    async listMootSessions(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await aiService.listMootSessions(req.user.id) });
    },

    /** @type {import("express").RequestHandler} */
    async startMoot(req, res) {
      res.status(201).json({ data: await aiService.startMoot(req.user.id, req.body) });
    },

    /** @type {import("express").RequestHandler} */
    async submitMootRound(req, res) {
      res.json({
        data: await aiService.submitMootRound(req.user.id, {
          ...req.body,
          sessionId: req.params.id,
        }),
      });
    },

    /** @type {import("express").RequestHandler} */
    async deleteMootSession(req, res) {
      await aiService.deleteMootSession(req.params.id, req.user.id);
      res.status(204).end();
    },
  };
}
