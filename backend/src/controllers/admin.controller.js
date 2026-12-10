import { requestContext } from "../utils/request-context.js";

/**
 * @param {{
 *   service: ReturnType<typeof import("../services/user.service.js").createUserService>
 * }} deps
 */
export function createAdminController({ service }) {
  return {
    /** @type {import("express").RequestHandler} */
    async listUsers(req, res) {
      res.setHeader("Cache-Control", "no-store");
      const result = await service.listUsers(req.validatedQuery);
      res.status(200).json(result);
    },

    /** @type {import("express").RequestHandler} */
    async updateUser(req, res) {
      const result = await service.updateUser(
        { actor: req.user, id: req.params.id, patch: req.body },
        requestContext(req),
      );
      res.status(200).json(result);
    },

    /** @type {import("express").RequestHandler} */
    async listAudit(req, res) {
      res.setHeader("Cache-Control", "no-store");
      const result = await service.listAudit(req.validatedQuery);
      res.status(200).json(result);
    },
  };
}
