import { randomUUID } from "node:crypto";

import { hasConnectProAccess } from "../config/plans.js";
import { badRequest, conflict, forbidden, notFound } from "../utils/app-error.js";
import { stripContactDetails } from "../utils/connect-sanitize.js";

const REP_RANKS = [
  { min: 100, label: "Senior Counsel" },
  { min: 50, label: "Learned Friend" },
  { min: 20, label: "Junior Counsel" },
  { min: 5, label: "Pupil" },
  { min: 0, label: "First-Year" },
];

export function rankForPoints(points) {
  const n = Number(points ?? 0);
  return REP_RANKS.find((r) => n >= r.min)?.label ?? "First-Year";
}

function emailDomainOf(email) {
  const parts = String(email ?? "")
    .toLowerCase()
    .trim()
    .split("@");
  return parts.length === 2 ? parts[1] : "";
}

function defaultHandleFromUser(user) {
  const base = String(user?.email ?? "student")
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 20);
  const suffix =
    String(user?.id ?? "")
      .replace(/-/g, "")
      .slice(0, 4) || "01";
  return `${base.length >= 3 ? base : "student"}_${suffix}`.slice(0, 30);
}

/**
 * Business logic for Onus Connect (verified student profiles, rooms, posts, moderation,
 * leaderboards, Case of the Week, peer IRAC review, reputation, and live moot matchmaking).
 *
 * @param {{
 *   repos: ReturnType<typeof import("../repositories/index.js").createRepositories>,
 *   studyService?: ReturnType<typeof import("./study.service.js").createStudyService>,
 *   logger?: import("pino").Logger,
 *   now?: () => Date
 * }} deps
 */
export function createConnectService({ repos, studyService, logger, now = () => new Date() }) {
  const connectRepo = repos.connect;

  async function audit(entry) {
    try {
      await repos.audit.record({
        actorId: entry.actorId ?? null,
        actorLabel: String(entry.actorLabel ?? "unknown").slice(0, 160),
        action: String(entry.action).slice(0, 80),
        targetType: String(entry.targetType ?? "connect").slice(0, 60),
        targetId: entry.targetId ?? null,
        detail: String(entry.detail ?? "").slice(0, 500),
        outcome: entry.outcome ?? "SUCCESS",
        ipAddress: entry.ip ?? null,
        userAgent: entry.userAgent?.slice(0, 255) ?? null,
        requestId: entry.requestId ?? null,
      });
    } catch (error) {
      logger?.warn?.({ err: error }, "Connect audit write failed");
    }
  }

  function toOwnProfileDto(profile, user, reputation = []) {
    const totalPoints = reputation.reduce((s, r) => s + r.points, 0);
    return {
      userId: profile.userId,
      handle: profile.handle,
      realName: user?.fullName ?? profile.fullName ?? null,
      showRealName: profile.showRealName,
      institutionId: profile.institutionId,
      institutionName: profile.institutionName ?? user?.institution ?? null,
      institution: user?.institution ?? profile.institutionName ?? null,
      studyLevel: profile.studyLevel ?? user?.studyLevel ?? "LLB_1",
      studyYear: user?.studyYear ?? null,
      region: profile.region,
      bio: profile.bio,
      verified: Boolean(profile.verified || user?.isVerifiedStudent),
      isVerifiedStudent: Boolean(profile.verified || user?.isVerifiedStudent),
      studentIdProofUrl: user?.studentIdProofUrl ?? null,
      verifiedAt: profile.verifiedAt,
      isModerator: profile.isModerator,
      recruiterOptIn: profile.isUnder18 ? false : profile.recruiterOptIn,
      isUnder18: profile.isUnder18,
      profilePublic: profile.isUnder18 ? false : profile.profilePublic,
      totalPoints,
      rank: rankForPoints(totalPoints),
      unitReputation: reputation.map((r) => ({
        unitId: r.unitId,
        points: r.points,
        rank: rankForPoints(r.points),
      })),
    };
  }

  function toPublicProfileDto(profile, reputation = []) {
    const totalPoints = reputation.reduce((s, r) => s + r.points, 0);
    return {
      handle: profile.handle,
      ...(profile.showRealName && !profile.isUnder18 && profile.fullName
        ? { realName: profile.fullName }
        : {}),
      institutionName: profile.institutionName,
      studyLevel: profile.studyLevel ?? "LLB_1",
      region: profile.region,
      bio: profile.bio,
      verified: profile.verified,
      isModerator: profile.isModerator,
      totalPoints,
      rank: rankForPoints(totalPoints),
      unitReputation: reputation.map((r) => ({
        unitId: r.unitId,
        points: r.points,
        rank: rankForPoints(r.points),
      })),
    };
  }

  async function ensureProfile(user) {
    let profile = await connectRepo.findProfileByUserId(user.id);
    if (profile) return profile;

    const domain = emailDomainOf(user.email);
    const matchedInst =
      user.emailVerifiedAt && domain
        ? await connectRepo.findInstitutionByEmailDomain(domain)
        : null;

    const inst =
      matchedInst ??
      (user.institutionId ? await connectRepo.findInstitutionById(user.institutionId) : null);
    profile = await connectRepo.upsertProfile(user.id, {
      handle: defaultHandleFromUser(user),
      institutionId: inst?.id ?? null,
      studyLevel: user.studyLevel ?? "LLB_1",
      region: inst?.region ?? null,
      bio: "",
      verifiedAt: matchedInst ? now() : null,
      showRealName: false,
      recruiterOptIn: false,
      isUnder18: false,
      profilePublic: true,
    });
    return profile;
  }

  async function requireVerifiedProfile(user) {
    const profile = await ensureProfile(user);
    if (!user.emailVerifiedAt && !profile.verified) {
      throw forbidden(
        "Verify your email address to post, react, or join Connect activities.",
      );
    }
    return profile;
  }

  async function requireModeratorOrStaff(user) {
    if (user.role === "ADMIN" || user.role === "LECTURER") return true;
    const profile = await connectRepo.findProfileByUserId(user.id);
    if (profile?.isModerator) return true;
    throw forbidden("Moderator or staff access is required.");
  }

  async function requirePro(user) {
    const ok = await hasConnectProAccess(user, repos);
    if (!ok) {
      throw forbidden(
        "This Connect feature requires Student (Semester Scholar) or higher. Upgrade in Settings & Billing.",
      );
    }
  }

  return {
    requirePro,
    requireModeratorOrStaff,

    /** @param {any} user */
    async getMyProfile(user) {
      const profile = await ensureProfile(user);
      const [rep, proAccess] = await Promise.all([
        connectRepo.listReputationByUser(user.id),
        hasConnectProAccess(user, repos),
      ]);
      return {
        ...toOwnProfileDto(profile, user, rep),
        proAccess,
      };
    },

    /** @param {any} user @param {Record<string, any>} input @param {Record<string, any>} context */
    async updateMyProfile(user, input, context = {}) {
      const current = await ensureProfile(user);
      const isUnder18 =
        input.isUnder18 !== undefined ? Boolean(input.isUnder18) : current.isUnder18;
      if (isUnder18 && input.recruiterOptIn === true) {
        throw badRequest("Recruiter visibility is disabled for users under 18.");
      }

      if (input.handle && input.handle !== current.handle) {
        const taken = await connectRepo.findProfileByHandle(input.handle);
        if (taken && taken.userId !== user.id) {
          throw conflict("That handle is already taken. Choose another one.");
        }
      }

      const patch = {};
      if (input.handle !== undefined) patch.handle = input.handle;
      if (input.studyLevel !== undefined) patch.studyLevel = input.studyLevel;
      if (input.region !== undefined) patch.region = input.region.trim();
      if (input.bio !== undefined) patch.bio = stripContactDetails(input.bio).text;
      if (input.showRealName !== undefined) patch.showRealName = Boolean(input.showRealName);
      if (input.isUnder18 !== undefined) patch.isUnder18 = isUnder18;

      if (isUnder18) {
        patch.recruiterOptIn = false;
        patch.profilePublic = false;
      } else {
        if (input.recruiterOptIn !== undefined)
          patch.recruiterOptIn = Boolean(input.recruiterOptIn);
        if (input.profilePublic !== undefined) patch.profilePublic = Boolean(input.profilePublic);
      }

      const updated = await connectRepo.upsertProfile(user.id, patch);
      const [rep, proAccess] = await Promise.all([
        connectRepo.listReputationByUser(user.id),
        hasConnectProAccess(user, repos),
      ]);
      await audit({
        actorId: user.id,
        actorLabel: user.email,
        action: "connect.profile_update",
        targetType: "connect_profile",
        targetId: user.id,
        detail: `Updated ${Object.keys(patch).join(", ")}`,
        ...context,
      });
      return { ...toOwnProfileDto(updated, user, rep), proAccess };
    },

    /** @param {any} user @param {Record<string, any>} context */
    async verifyCampusProfile(user, context = {}) {
      const profile = await ensureProfile(user);
      if (!user.emailVerifiedAt) {
        throw badRequest("Verify your email address first before verifying your campus profile.");
      }
      const domain = emailDomainOf(user.email);
      const inst = domain ? await connectRepo.findInstitutionByEmailDomain(domain) : null;
      if (!inst) {
        throw badRequest(
          `Your email domain (${domain || "unknown"}) is not matched to a Kenyan law school yet. Contact support to register your campus domain.`,
        );
      }
      const updated = await connectRepo.upsertProfile(user.id, {
        institutionId: inst.id,
        region: profile.region ?? inst.region ?? null,
        verifiedAt: profile.verifiedAt ? new Date(profile.verifiedAt) : now(),
      });
      const [rep, proAccess] = await Promise.all([
        connectRepo.listReputationByUser(user.id),
        hasConnectProAccess(user, repos),
      ]);
      await audit({
        actorId: user.id,
        actorLabel: user.email,
        action: "connect.profile_verify",
        targetType: "connect_profile",
        targetId: user.id,
        detail: `Verified against ${inst.name} (${domain})`,
        ...context,
      });
      return { ...toOwnProfileDto(updated, user, rep), proAccess };
    },

    /** @param {any} viewer @param {string} handle */
    async getPublicProfile(viewer, handle) {
      const profile = await connectRepo.findProfileByHandle(handle);
      if (!profile || profile.isUnder18 || !profile.profilePublic) {
        throw notFound("Profile not found.");
      }
      if (viewer?.id && viewer.id !== profile.userId) {
        const blocked = await connectRepo.isBlockedEitherWay(viewer.id, profile.userId);
        if (blocked) throw notFound("Profile not found.");
      }
      const rep = await connectRepo.listReputationByUser(profile.userId);
      return toPublicProfileDto(profile, rep);
    },

    // ---- Rooms & Posts -------------------------------------------------------------------

    /** @param {string} userId @param {string} type */
    listRooms(userId, type = "all") {
      return connectRepo.listRooms({ type, userId });
    },

    /** @param {string} userId @param {string} roomId */
    async joinRoom(userId, roomId) {
      const room = await connectRepo.findRoomById(roomId);
      if (!room || room.isArchived) throw notFound("Room not found.");
      await connectRepo.joinRoom(roomId, userId);
      return { joined: true, roomId };
    },

    /** @param {string} userId @param {string} roomId */
    async leaveRoom(userId, roomId) {
      const room = await connectRepo.findRoomById(roomId);
      if (!room) throw notFound("Room not found.");
      await connectRepo.leaveRoom(roomId, userId);
      return { joined: false, roomId };
    },

    /** @param {string} viewerId @param {string} roomId */
    async listPosts(viewerId, roomId) {
      const room = await connectRepo.findRoomById(roomId);
      if (!room || room.isArchived) throw notFound("Room not found.");
      return connectRepo.listPosts({ roomId, viewerId });
    },

    /** @param {any} user @param {string} roomId @param {Record<string, any>} input */
    async createPost(user, roomId, input) {
      await requireVerifiedProfile(user);
      const room = await connectRepo.findRoomById(roomId);
      if (!room || room.isArchived) throw notFound("Room not found.");

      if (input.parentPostId) {
        const parent = await connectRepo.findPostById(input.parentPostId);
        if (!parent || parent.room_id !== roomId || parent.status !== "active") {
          throw notFound("Parent post not found in this room.");
        }
      }

      if (input.sourceId) {
        const [src] = await repos.study.listSourcesByIds([input.sourceId]);
        if (!src) throw badRequest("Selected Onus source was not found.");
      }

      const cleanTitle = input.title ? stripContactDetails(input.title).text : null;
      const cleanBodyResult = stripContactDetails(input.body);
      if (cleanBodyResult.text.length < 3) {
        throw badRequest("Posts cannot consist only of links or contact details.");
      }

      const post = await connectRepo.createPost({
        id: randomUUID(),
        roomId,
        authorId: user.id,
        parentPostId: input.parentPostId ?? null,
        kind: input.kind,
        title: cleanTitle,
        body: cleanBodyResult.text,
        sourceId: input.sourceId ?? null,
      });

      return {
        post,
        strippedContactCount: cleanBodyResult.removed,
      };
    },

    /** @param {any} user @param {string} postId @param {Record<string, any>} context */
    async deletePost(user, postId, context = {}) {
      const post = await connectRepo.findPostById(postId);
      if (!post || post.status === "removed") throw notFound("Post not found.");
      const isAuthor = post.author_id === user.id;
      if (!isAuthor) {
        await requireModeratorOrStaff(user);
      }
      await connectRepo.updatePostStatus(postId, "removed");
      await audit({
        actorId: user.id,
        actorLabel: user.email,
        action: isAuthor ? "connect.post_delete" : "connect.post_moderate_remove",
        targetType: "connect_post",
        targetId: postId,
        detail: isAuthor ? "Author removed post" : "Moderator removed post",
        ...context,
      });
      return { removed: true };
    },

    /** @param {any} user @param {string} postId @param {"helpful" | "insightful"} reaction */
    async reactToPost(user, postId, reaction) {
      await requireVerifiedProfile(user);
      const post = await connectRepo.findPostById(postId);
      if (!post || post.status !== "active") throw notFound("Post not found.");
      if (post.author_id === user.id) {
        throw badRequest("You cannot react to your own post.");
      }
      const res = await connectRepo.togglePostReaction({ postId, userId: user.id, reaction });
      if (
        reaction === "helpful" &&
        post.author_id &&
        typeof connectRepo.grantReputation === "function"
      ) {
        const refId = `${postId}:${user.id}`;
        if (res.active) {
          await connectRepo.grantReputation({
            userId: post.author_id,
            unitId: post.room_unit_id ?? "general",
            sourceType: "helpful_post",
            sourceRefId: refId,
            points: 2,
          });
        } else {
          await connectRepo.revokeReputation({
            userId: post.author_id,
            sourceType: "helpful_post",
            sourceRefId: refId,
          });
        }
      }
      return { postId, reaction, ...res };
    },

    // ---- Blocks & Reports ----------------------------------------------------------------

    /** @param {string} userId */
    listBlocks(userId) {
      return connectRepo.listBlocks(userId);
    },

    /** @param {any} user @param {string} targetUserId @param {Record<string, any>} context */
    async blockUser(user, targetUserId, context = {}) {
      if (user.id === targetUserId) throw badRequest("You cannot block yourself.");
      const target = await repos.users.findById(targetUserId);
      if (!target) throw notFound("User not found.");
      await connectRepo.addBlock(user.id, targetUserId);
      await audit({
        actorId: user.id,
        actorLabel: user.email,
        action: "connect.user_block",
        targetType: "user",
        targetId: targetUserId,
        detail: "Blocked user in Onus Connect",
        ...context,
      });
      return { blocked: true, userId: targetUserId };
    },

    /** @param {string} userId @param {string} targetUserId */
    async unblockUser(userId, targetUserId) {
      await connectRepo.removeBlock(userId, targetUserId);
      return { blocked: false, userId: targetUserId };
    },

    /** @param {any} user @param {{ targetType: string, targetId: string, reason: string, notes: string }} input @param {Record<string, any>} context */
    async createReport(user, input, context = {}) {
      await ensureProfile(user);
      let targetUserId = null;
      if (input.targetType === "post") {
        const post = await connectRepo.findPostById(input.targetId);
        if (!post) throw notFound("Reported post not found.");
        targetUserId = post.author_id ?? null;
      } else if (input.targetType === "profile") {
        const target = await repos.users.findById(input.targetId);
        if (!target) throw notFound("Reported profile not found.");
        targetUserId = target.id;
      }
      const report = await connectRepo.createReport({
        id: randomUUID(),
        targetType: input.targetType,
        targetId: input.targetId,
        targetUserId,
        reporterId: user.id,
        reason: input.reason,
        notes: stripContactDetails(input.notes ?? "").text,
      });
      await audit({
        actorId: user.id,
        actorLabel: user.email,
        action: "connect.report_create",
        targetType: input.targetType,
        targetId: input.targetId,
        detail: `Reason: ${input.reason}`,
        ...context,
      });
      return report;
    },

    // ---- Leaderboards (M2) ---------------------------------------------------------------

    /** @param {{ scope: "students" | "universities", period: "weekly" | "all_time", unitId?: string }} query */
    getLeaderboards(query) {
      return connectRepo.getLeaderboards({ ...query, now: now() });
    },

    // ---- Case of the Week & Reputation (M3) ----------------------------------------------

    /** @param {string} viewerId */
    listChallenges(viewerId) {
      return connectRepo.listChallenges(viewerId, now());
    },

    /** @param {string} viewerId @param {string} challengeId */
    async getChallengeDetail(viewerId, challengeId) {
      const detail = await connectRepo.getChallengeDetail(challengeId, viewerId, now());
      if (!detail) throw notFound("Challenge not found.");
      return detail;
    },

    /** @param {any} user @param {string} challengeId @param {{ answerText: string }} input */
    async submitChallengeEntry(user, challengeId, input) {
      await requireVerifiedProfile(user);
      const challenge = await connectRepo.getChallengeDetail(challengeId, user.id, now());
      if (!challenge) throw notFound("Challenge not found.");
      if (challenge.status !== "active") {
        throw badRequest("This Case of the Week is not currently open for submissions.");
      }

      const clean = stripContactDetails(input.answerText).text;
      const review = studyService
        ? await studyService.reviewIrac(user.id, {
            unitId: challenge.unitId,
            questionText: `${challenge.title}: ${challenge.prompt}`,
            answer: clean,
          })
        : { band: "C — Pass", score: 15, outOf: 25, components: [] };

      const entry = await connectRepo.upsertChallengeEntry({
        id: randomUUID(),
        challengeId,
        userId: user.id,
        answerText: clean,
        iracScore: review.score,
        iracOutOf: review.outOf,
        iracBand: review.band,
        iracReview: review,
      });

      const pct = review.outOf ? review.score / review.outOf : 0;
      const pts = pct >= 0.65 ? 10 : 5;
      await connectRepo.grantReputation({
        userId: user.id,
        unitId: challenge.unitId,
        sourceType: "challenge",
        sourceRefId: challengeId,
        points: pts,
      });

      return { entry, review, pointsAwarded: pts };
    },

    /** @param {any} user @param {string} challengeId @param {string} entryId */
    async voteChallengeEntry(user, challengeId, entryId) {
      await requireVerifiedProfile(user);
      const entry = await connectRepo.findChallengeEntryById(entryId);
      if (!entry || entry.challenge_id !== challengeId) {
        throw notFound("Challenge entry not found.");
      }
      if (entry.user_id === user.id) {
        throw badRequest("You cannot vote for your own entry.");
      }
      const res = await connectRepo.toggleChallengeVote(entryId, user.id);
      const refId = `${entryId}:${user.id}`;
      if (res.voted) {
        await connectRepo.grantReputation({
          userId: entry.user_id,
          unitId: entry.unit_id,
          sourceType: "challenge_vote",
          sourceRefId: refId,
          points: 1,
        });
      } else {
        await connectRepo.revokeReputation({
          userId: entry.user_id,
          sourceType: "challenge_vote",
          sourceRefId: refId,
        });
      }
      return { entryId, ...res };
    },

    // ---- Peer IRAC Review (M4, Paid: semester_scholar+) ----------------------------------

    /** @param {any} user */
    async listPeerReviews(user) {
      await requirePro(user);
      return connectRepo.listPeerReviews(user.id);
    },

    /** @param {any} user @param {{ unitId: string, paperId?: string, questionText: string, answerText: string }} input */
    async createPeerReview(user, input) {
      await requirePro(user);
      await requireVerifiedProfile(user);
      return connectRepo.createPeerReview({
        id: randomUUID(),
        unitId: input.unitId,
        paperId: input.paperId ?? null,
        questionText: stripContactDetails(input.questionText).text,
        authorId: user.id,
        answerText: stripContactDetails(input.answerText).text,
      });
    },

    /** @param {any} user @param {string} id */
    async claimPeerReview(user, id) {
      await requirePro(user);
      await requireVerifiedProfile(user);
      const row = await connectRepo.findPeerReviewById(id);
      if (!row) throw notFound("Peer review submission not found.");
      if (row.author_id === user.id) {
        throw badRequest("You cannot claim your own submission for peer review.");
      }
      const ok = await connectRepo.claimPeerReview(id, user.id);
      if (!ok) throw conflict("This submission has already been claimed by another student.");
      const list = await connectRepo.listPeerReviews(user.id);
      return list.find((x) => x.id === id) ?? null;
    },

    /** @param {any} user @param {string} id @param {{ peerFeedback: string, peerScore: number }} input */
    async submitPeerReview(user, id, input) {
      await requirePro(user);
      await requireVerifiedProfile(user);
      const row = await connectRepo.findPeerReviewById(id);
      if (!row) throw notFound("Peer review submission not found.");
      if (row.reviewer_id !== user.id || row.status !== "claimed") {
        throw forbidden("Claim this submission before submitting your peer review.");
      }
      const aiReview = studyService
        ? await studyService.reviewIrac(user.id, {
            unitId: row.unit_id,
            paperId: row.paper_id ?? undefined,
            questionText: row.question_text,
            answer: row.answer_text,
          })
        : { band: "C — Pass", score: 15, outOf: 25, components: [] };

      const updated = await connectRepo.submitPeerReview({
        id,
        reviewerId: user.id,
        peerFeedback: stripContactDetails(input.peerFeedback).text,
        peerScore: input.peerScore,
        aiReview,
      });

      await connectRepo.grantReputation({
        userId: user.id,
        unitId: row.unit_id,
        sourceType: "peer_review",
        sourceRefId: id,
        points: 5,
      });

      return updated;
    },

    // ---- Live Moot Matchmaking (M5, Paid: semester_scholar+) ------------------------------

    /** @param {any} user */
    async getMatchmakingStatus(user) {
      await requirePro(user);
      return connectRepo.getMatchmakingStatus(user.id);
    },

    /** @param {any} user @param {{ unitId: string, preferredSide: "appellant"|"respondent"|"any" }} input */
    async joinMatchmaking(user, input) {
      await requirePro(user);
      const profile = await requireVerifiedProfile(user);
      const topics = await repos.study.listTopics();
      const problem = topics.find((t) => t.unitId === input.unitId) ??
        topics[0] ?? {
          id: `topic-${input.unitId}`,
          title: `${input.unitId.toUpperCase()} Cross-Campus Moot`,
          issue:
            "Whether the appellant has established a valid legal claim on the governing authorities.",
        };
      const inviteCode = `MM-${randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;
      return connectRepo.joinMatchmakingQueue({
        userId: user.id,
        institutionId: profile.institutionId ?? null,
        unitId: input.unitId,
        preferredSide: input.preferredSide,
        inviteCode,
        problem,
      });
    },

    /** @param {any} user */
    async leaveMatchmaking(user) {
      await requirePro(user);
      return connectRepo.leaveMatchmakingQueue(user.id);
    },

    // ---- Admin & Moderator Connect Management (M6) ---------------------------------------

    /** @param {any} actor */
    async adminListReports(actor) {
      await requireModeratorOrStaff(actor);
      return connectRepo.listReports();
    },

    /** @param {any} actor @param {string} id @param {{ status: string, reviewerNote?: string, actionTaken?: string }} input @param {Record<string, any>} context */
    async adminReviewReport(actor, id, input, context = {}) {
      await requireModeratorOrStaff(actor);
      const updated = await connectRepo.reviewReport({
        id,
        status: input.status,
        reviewerId: actor.id,
        reviewerNote: (input.reviewerNote ?? "").trim(),
        actionTaken: input.actionTaken ?? "none",
      });
      if (!updated) throw notFound("Report not found.");
      await audit({
        actorId: actor.id,
        actorLabel: actor.email,
        action: "connect.report_review",
        targetType: "connect_report",
        targetId: id,
        detail: `Status ${input.status}, action ${input.actionTaken ?? "none"}`,
        ...context,
      });
      return updated;
    },

    /** @param {string} userId */
    adminListRooms(userId) {
      return connectRepo.listRooms({ type: "all", userId, includeArchived: true });
    },

    /** @param {any} actor @param {{ name: string, description?: string, roomType: string, unitId?: string, institutionId?: string, region?: string }} input @param {Record<string, any>} context */
    async adminCreateRoom(actor, input, context = {}) {
      const slugBase = input.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 50);
      const slug = `${input.roomType}-${slugBase}-${randomUUID().slice(0, 4)}`;
      const room = await connectRepo.createRoom({
        id: randomUUID(),
        slug,
        name: input.name.trim(),
        description: (input.description ?? "").trim(),
        roomType: input.roomType,
        unitId: input.unitId ?? null,
        institutionId: input.institutionId ?? null,
        region: input.region ?? null,
        createdBy: actor.id,
      });
      await audit({
        actorId: actor.id,
        actorLabel: actor.email,
        action: "connect.room_create",
        targetType: "connect_room",
        targetId: room?.id ?? null,
        detail: `Created ${input.roomType} room ${input.name}`,
        ...context,
      });
      return room;
    },

    /** @param {any} actor @param {string} roomId @param {Record<string, any>} patch @param {Record<string, any>} context */
    async adminUpdateRoom(actor, roomId, patch, context = {}) {
      const existing = await connectRepo.findRoomById(roomId);
      if (!existing) throw notFound("Room not found.");
      const updated = await connectRepo.updateRoom(roomId, patch);
      await audit({
        actorId: actor.id,
        actorLabel: actor.email,
        action: "connect.room_update",
        targetType: "connect_room",
        targetId: roomId,
        detail: `Updated ${Object.keys(patch).join(", ")}`,
        ...context,
      });
      return updated;
    },

    /** @param {string} actorId */
    adminListChallenges(actorId) {
      return connectRepo.listChallenges(actorId, now());
    },

    /** @param {any} actor @param {{ briefId: string, title: string, prompt: string, startsAt: string, endsAt: string }} input @param {Record<string, any>} context */
    async adminCreateChallenge(actor, input, context = {}) {
      const brief = await repos.study.findBriefById(input.briefId);
      if (!brief) throw notFound("Case brief not found.");
      const startsAt = new Date(input.startsAt);
      const endsAt = new Date(input.endsAt);
      if (endsAt <= startsAt) throw badRequest("End date must be after start date.");
      const challenge = await connectRepo.createChallenge({
        id: randomUUID(),
        briefId: brief.id,
        unitId: brief.unitId,
        title: input.title.trim(),
        prompt: input.prompt.trim(),
        startsAt,
        endsAt,
        createdBy: actor.id,
      });
      await audit({
        actorId: actor.id,
        actorLabel: actor.email,
        action: "connect.challenge_create",
        targetType: "connect_challenge",
        targetId: challenge?.id ?? null,
        detail: `Scheduled Case of the Week: ${input.title}`,
        ...context,
      });
      return challenge;
    },

    /** @param {any} actor @param {string} id @param {Record<string, any>} patch @param {Record<string, any>} context */
    async adminUpdateChallenge(actor, id, patch, context = {}) {
      const existing = await connectRepo.getChallengeDetail(id, actor.id, now());
      if (!existing) throw notFound("Challenge not found.");
      const updated = await connectRepo.updateChallenge(id, patch, actor.id);
      await audit({
        actorId: actor.id,
        actorLabel: actor.email,
        action: "connect.challenge_update",
        targetType: "connect_challenge",
        targetId: id,
        detail: `Updated ${Object.keys(patch).join(", ")}`,
        ...context,
      });
      return updated;
    },

    /** @param {any} actor @param {string} userId @param {boolean} isModerator @param {Record<string, any>} context */
    async adminSetModerator(actor, userId, isModerator, context = {}) {
      const user = await repos.users.findById(userId);
      if (!user) throw notFound("User not found.");
      await ensureProfile(user);
      const updated = await connectRepo.setModerator(userId, isModerator);
      await audit({
        actorId: actor.id,
        actorLabel: actor.email,
        action: "connect.moderator_update",
        targetType: "connect_profile",
        targetId: userId,
        detail: `Set isModerator=${Boolean(isModerator)}`,
        ...context,
      });
      return updated;
    },
  };
}
