import { toUserDto } from "../utils/dto.js";
import { requestContext } from "../utils/request-context.js";

/**
 * @param {{
 *   service: ReturnType<typeof import("../services/user.service.js").createUserService>
 * }} deps
 */
export function createMeController({ service }) {
  return {
    /** @type {import("express").RequestHandler} */
    getProfile(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ user: toUserDto(req.user) });
    },

    /** @type {import("express").RequestHandler} */
    async updateProfile(req, res) {
      const result = await service.updateProfile(
        { user: req.user, patch: req.body },
        requestContext(req),
      );
      res.status(200).json(result);
    },

    /** @type {import("express").RequestHandler} */
    async exportData(req, res) {
      const result = await service.exportData({ user: req.user });
      res.setHeader("Content-Disposition", 'attachment; filename="onus-data-export.json"');
      res.status(200).json(result);
    },

    /** @type {import("express").RequestHandler} */
    async requestDeletion(req, res) {
      const result = await service.requestDeletion({ user: req.user }, requestContext(req));
      res.status(202).json(result);
    },
  };
}
