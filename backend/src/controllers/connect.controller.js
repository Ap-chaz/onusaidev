import { requestContext } from "../utils/request-context.js";

/**
 * HTTP handlers for Onus Connect (`/api/connect/*`).
 *
 * @param {{
 *   connectService: ReturnType<typeof import("../services/connect.service.js").createConnectService>
 * }} deps
 */
export function createConnectController({ connectService }) {
  return {
    /** @type {import("express").RequestHandler} */
    async getMyProfile(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await connectService.getMyProfile(req.user) });
    },

    /** @type {import("express").RequestHandler} */
    async updateMyProfile(req, res) {
      const data = await connectService.updateMyProfile(req.user, req.body, requestContext(req));
      res.json({ data });
    },

    /** @type {import("express").RequestHandler} */
    async verifyCampusProfile(req, res) {
      const data = await connectService.verifyCampusProfile(req.user, requestContext(req));
      res.json({ data });
    },

    /** @type {import("express").RequestHandler} */
    async getPublicProfile(req, res) {
      res.json({ data: await connectService.getPublicProfile(req.user, req.params.handle) });
    },

    /** @type {import("express").RequestHandler} */
    async listRooms(req, res) {
      res.setHeader("Cache-Control", "no-store");
      const type = req.validatedQuery?.type ?? "all";
      res.json({ data: await connectService.listRooms(req.user.id, type) });
    },

    /** @type {import("express").RequestHandler} */
    async joinRoom(req, res) {
      res.json({ data: await connectService.joinRoom(req.user.id, req.params.roomId) });
    },

    /** @type {import("express").RequestHandler} */
    async leaveRoom(req, res) {
      res.json({ data: await connectService.leaveRoom(req.user.id, req.params.roomId) });
    },

    /** @type {import("express").RequestHandler} */
    async listPosts(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await connectService.listPosts(req.user.id, req.params.roomId) });
    },

    /** @type {import("express").RequestHandler} */
    async createPost(req, res) {
      const data = await connectService.createPost(req.user, req.params.roomId, req.body);
      res.status(201).json({ data });
    },

    /** @type {import("express").RequestHandler} */
    async deletePost(req, res) {
      res.json({
        data: await connectService.deletePost(req.user, req.params.postId, requestContext(req)),
      });
    },

    /** @type {import("express").RequestHandler} */
    async reactToPost(req, res) {
      const data = await connectService.reactToPost(req.user, req.params.postId, req.body.reaction);
      res.json({ data });
    },

    /** @type {import("express").RequestHandler} */
    async listBlocks(req, res) {
      res.json({ data: await connectService.listBlocks(req.user.id) });
    },

    /** @type {import("express").RequestHandler} */
    async blockUser(req, res) {
      res.status(201).json({
        data: await connectService.blockUser(req.user, req.params.userId, requestContext(req)),
      });
    },

    /** @type {import("express").RequestHandler} */
    async unblockUser(req, res) {
      res.json({ data: await connectService.unblockUser(req.user.id, req.params.userId) });
    },

    /** @type {import("express").RequestHandler} */
    async createReport(req, res) {
      res.status(201).json({
        data: await connectService.createReport(req.user, req.body, requestContext(req)),
      });
    },

    /** @type {import("express").RequestHandler} */
    async getLeaderboards(req, res) {
      res.setHeader("Cache-Control", "no-store");
      const q = req.validatedQuery ?? { scope: "students", period: "weekly", unitId: "all" };
      res.json({ data: await connectService.getLeaderboards(q) });
    },

    /** @type {import("express").RequestHandler} */
    async listChallenges(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await connectService.listChallenges(req.user.id) });
    },

    /** @type {import("express").RequestHandler} */
    async getChallengeDetail(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await connectService.getChallengeDetail(req.user.id, req.params.id) });
    },

    /** @type {import("express").RequestHandler} */
    async submitChallengeEntry(req, res) {
      const data = await connectService.submitChallengeEntry(req.user, req.params.id, req.body);
      res.status(201).json({ data });
    },

    /** @type {import("express").RequestHandler} */
    async voteChallengeEntry(req, res) {
      const data = await connectService.voteChallengeEntry(
        req.user,
        req.params.id,
        req.params.entryId,
      );
      res.json({ data });
    },

    /** @type {import("express").RequestHandler} */
    async listPeerReviews(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await connectService.listPeerReviews(req.user) });
    },

    /** @type {import("express").RequestHandler} */
    async createPeerReview(req, res) {
      const data = await connectService.createPeerReview(req.user, req.body);
      res.status(201).json({ data });
    },

    /** @type {import("express").RequestHandler} */
    async claimPeerReview(req, res) {
      const data = await connectService.claimPeerReview(req.user, req.params.id);
      res.json({ data });
    },

    /** @type {import("express").RequestHandler} */
    async submitPeerReview(req, res) {
      const data = await connectService.submitPeerReview(req.user, req.params.id, req.body);
      res.json({ data });
    },

    /** @type {import("express").RequestHandler} */
    async getMatchmakingStatus(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await connectService.getMatchmakingStatus(req.user) });
    },

    /** @type {import("express").RequestHandler} */
    async joinMatchmaking(req, res) {
      res.json({ data: await connectService.joinMatchmaking(req.user, req.body) });
    },

    /** @type {import("express").RequestHandler} */
    async leaveMatchmaking(req, res) {
      res.json({ data: await connectService.leaveMatchmaking(req.user) });
    },
  };
}
