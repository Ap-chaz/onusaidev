import { requestContext } from "../utils/request-context.js";

/**
 * HTTP handlers for Admin Console endpoints. Request validation runs before
 * every handler; authorization is enforced at the route layer.
 *
 * @param {{
 *   consoleService: ReturnType<typeof import("../services/admin-console.service.js").createAdminConsoleService>
 * }} deps
 */
export function createAdminConsoleController({ consoleService }) {
  const actorContext = (req) => ({
    actor: req.user,
    ...requestContext(req),
  });

  return {
    /** @type {import("express").RequestHandler} */
    async listDocuments(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await consoleService.listDocuments() });
    },

    /** @type {import("express").RequestHandler} */
    async addDocument(req, res) {
      const doc = await consoleService.addDocument(req.body, actorContext(req));
      res.status(201).json({ data: doc });
    },

    /** @type {import("express").RequestHandler} */
    async updateDocument(req, res) {
      const doc = await consoleService.updateDocument(req.params.id, req.body, actorContext(req));
      res.json({ data: doc });
    },

    /** @type {import("express").RequestHandler} */
    async deleteDocument(req, res) {
      await consoleService.deleteDocument(req.params.id, actorContext(req));
      res.status(204).end();
    },

    /** @type {import("express").RequestHandler} */
    async listSyncLogs(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await consoleService.listSyncLogs() });
    },

    /** @type {import("express").RequestHandler} */
    async listFlags(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await consoleService.listFlags() });
    },

    /** @type {import("express").RequestHandler} */
    async listFlagAssignees(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await consoleService.listFlagAssignees() });
    },

    /** @type {import("express").RequestHandler} */
    async reviewFlag(req, res) {
      const flag = await consoleService.reviewFlag(req.params.id, req.body, actorContext(req));
      res.json({ data: flag });
    },

    /** @type {import("express").RequestHandler} */
    async getLatestEval(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await consoleService.getLatestEval() });
    },

    /** @type {import("express").RequestHandler} */
    async runEval(req, res) {
      const run = await consoleService.runEval(actorContext(req));
      res.status(201).json({ data: run });
    },

    /** @type {import("express").RequestHandler} */
    async getEvalHistory(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await consoleService.getEvalHistory() });
    },

    /** @type {import("express").RequestHandler} */
    async inviteUser(req, res) {
      const invited = await consoleService.inviteUser(req.body, actorContext(req));
      res.status(201).json({ user: invited });
    },

    /** @type {import("express").RequestHandler} */
    async getUsageSettings(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await consoleService.getUsageSettings() });
    },

    /** @type {import("express").RequestHandler} */
    async updateUsageSettings(req, res) {
      const settings = await consoleService.updateUsageSettings(req.body, actorContext(req));
      res.json({ data: settings });
    },

    /** @type {import("express").RequestHandler} */
    async getUsage(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await consoleService.getUsage() });
    },

    /** @type {import("express").RequestHandler} */
    async listInstitutions(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await consoleService.listInstitutions() });
    },

    /** @type {import("express").RequestHandler} */
    async listPayments(req, res) {
      res.setHeader("Cache-Control", "no-store");
      const status = typeof req.query.status === "string" ? req.query.status : "all";
      const q = typeof req.query.q === "string" ? req.query.q : "";
      res.json({ data: await consoleService.listPayments({ status, q }) });
    },

    /** @type {import("express").RequestHandler} */
    async updateInstitution(req, res) {
      const inst = await consoleService.updateInstitution(
        req.params.id,
        req.body,
        actorContext(req),
      );
      res.json({ data: inst });
    },
  };
}
