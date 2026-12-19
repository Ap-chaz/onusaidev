import { Router } from "express";

import { createConnectController } from "../controllers/connect.controller.js";
import { createRateLimiter, userRateLimitMiddleware } from "../middleware/rate-limit.js";
import { validate } from "../middleware/validate.js";
import {
  challengeEntryVoteParamSchema,
  challengeIdParamSchema,
  createPeerReviewSchema,
  createPostSchema,
  createReportSchema,
  handleParamSchema,
  joinMatchmakingSchema,
  leaderboardQuerySchema,
  listRoomsQuerySchema,
  peerReviewIdParamSchema,
  postIdParamSchema,
  reactPostSchema,
  roomIdParamSchema,
  submitChallengeEntrySchema,
  submitPeerReviewSchema,
  updateProfileSchema,
  userIdParamSchema,
} from "../validators/connect.validator.js";

/**
 * Onus Connect router (mounted at `/api/connect`).
 *
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   connectService: ReturnType<typeof import("../services/connect.service.js").createConnectService>
 * }} deps
 */
export function connectRouter({ auth, connectService, credits }) {
  const router = Router();
  const controller = createConnectController({ connectService });
  const reqAuth = auth.requireAuth;
  const reqCredits = credits?.requireCredits ?? (() => (_req, _res, next) => next());

  const postBurst = userRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, max: 6 }),
    "connect_post",
  );
  const reportBurst = userRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, max: 5 }),
    "connect_report",
  );

  // Profiles & campus verification
  router.get("/profile", reqAuth, controller.getMyProfile);
  router.put(
    "/profile",
    reqAuth,
    validate({ body: updateProfileSchema }),
    controller.updateMyProfile,
  );
  router.post("/profile/verify", reqAuth, controller.verifyCampusProfile);
  router.get(
    "/profiles/:handle",
    reqAuth,
    validate({ params: handleParamSchema }),
    controller.getPublicProfile,
  );

  // Rooms, posts, reactions
  router.get("/rooms", reqAuth, validate({ query: listRoomsQuerySchema }), controller.listRooms);
  router.post(
    "/rooms/:roomId/join",
    reqAuth,
    validate({ params: roomIdParamSchema }),
    controller.joinRoom,
  );
  router.delete(
    "/rooms/:roomId/join",
    reqAuth,
    validate({ params: roomIdParamSchema }),
    controller.leaveRoom,
  );
  router.get(
    "/rooms/:roomId/posts",
    reqAuth,
    validate({ params: roomIdParamSchema }),
    controller.listPosts,
  );
  router.post(
    "/rooms/:roomId/posts",
    reqAuth,
    postBurst,
    validate({ params: roomIdParamSchema, body: createPostSchema }),
    controller.createPost,
  );
  router.delete(
    "/posts/:postId",
    reqAuth,
    validate({ params: postIdParamSchema }),
    controller.deletePost,
  );
  router.put(
    "/posts/:postId/reactions",
    reqAuth,
    validate({ params: postIdParamSchema, body: reactPostSchema }),
    controller.reactToPost,
  );

  // Safety: blocks & reports (no DMs)
  router.get("/blocks", reqAuth, controller.listBlocks);
  router.post(
    "/blocks/:userId",
    reqAuth,
    validate({ params: userIdParamSchema }),
    controller.blockUser,
  );
  router.delete(
    "/blocks/:userId",
    reqAuth,
    validate({ params: userIdParamSchema }),
    controller.unblockUser,
  );
  router.post(
    "/reports",
    reqAuth,
    reportBurst,
    validate({ body: createReportSchema }),
    controller.createReport,
  );

  // Leaderboards (free)
  router.get(
    "/leaderboards",
    reqAuth,
    validate({ query: leaderboardQuerySchema }),
    controller.getLeaderboards,
  );

  // Case of the Week (free)
  router.get("/challenges", reqAuth, controller.listChallenges);
  router.get(
    "/challenges/:id",
    reqAuth,
    validate({ params: challengeIdParamSchema }),
    controller.getChallengeDetail,
  );
  router.post(
    "/challenges/:id/entries",
    reqAuth,
    validate({ params: challengeIdParamSchema, body: submitChallengeEntrySchema }),
    reqCredits(1),
    controller.submitChallengeEntry,
  );
  router.put(
    "/challenges/:id/entries/:entryId/vote",
    reqAuth,
    validate({ params: challengeEntryVoteParamSchema }),
    controller.voteChallengeEntry,
  );

  // Peer IRAC Review (paid: semester_scholar+)
  router.get("/peer-reviews", reqAuth, controller.listPeerReviews);
  router.post(
    "/peer-reviews",
    reqAuth,
    validate({ body: createPeerReviewSchema }),
    controller.createPeerReview,
  );
  router.post(
    "/peer-reviews/:id/claim",
    reqAuth,
    validate({ params: peerReviewIdParamSchema }),
    controller.claimPeerReview,
  );
  router.post(
    "/peer-reviews/:id/submit",
    reqAuth,
    validate({ params: peerReviewIdParamSchema, body: submitPeerReviewSchema }),
    reqCredits(1),
    controller.submitPeerReview,
  );

  // Live Moot Matchmaking (paid: semester_scholar+)
  router.get("/matchmaking/status", reqAuth, controller.getMatchmakingStatus);
  router.post(
    "/matchmaking/join",
    reqAuth,
    validate({ body: joinMatchmakingSchema }),
    controller.joinMatchmaking,
  );
  router.delete("/matchmaking/leave", reqAuth, controller.leaveMatchmaking);

  return router;
}
