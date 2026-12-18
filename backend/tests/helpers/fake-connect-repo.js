import { randomUUID } from "node:crypto";
import { computeStreakDays } from "../../src/utils/streak.js";

/**
 * In-memory Connect repository for tests, matching `src/repositories/connect.repository.js`.
 *
 * @param {{
 *   users: any[],
 *   institutions: any[],
 *   study: any,
 *   ai?: any,
 *   seed?: Record<string, any>
 * }} deps
 */
export function createFakeConnectRepo({ users, institutions, study, ai, seed = {} }) {
  const institutionDomains = [...(seed.institutionDomains ?? [])];
  const profiles = [...(seed.connectProfiles ?? [])];
  const rooms = [...(seed.connectRooms ?? [])];
  const roomMembers = [...(seed.connectRoomMembers ?? [])];
  const posts = [...(seed.connectPosts ?? [])];
  const reactions = [...(seed.connectReactions ?? [])];
  const blocks = [...(seed.connectBlocks ?? [])];
  const reports = [...(seed.connectReports ?? [])];
  const reputationEvents = [...(seed.connectReputationEvents ?? [])];
  const challenges = [...(seed.connectChallenges ?? [])];
  const challengeEntries = [...(seed.connectChallengeEntries ?? [])];
  const challengeVotes = [...(seed.connectChallengeVotes ?? [])];
  const peerReviews = [...(seed.connectPeerReviews ?? [])];
  const mootQueue = [...(seed.connectMootQueue ?? [])];
  const mootMatches = [...(seed.connectMootMatches ?? [])];

  const hydrateProfile = (p) => {
    if (!p || p.deletedAt) return null;
    const inst = institutions.find((i) => i.id === p.institutionId) ?? null;
    const user = users.find((u) => u.id === p.userId) ?? null;
    const isUnder18 = Boolean(p.isUnder18);
    return {
      userId: p.userId,
      handle: p.handle,
      institutionId: p.institutionId ?? null,
      institutionName: inst?.name ?? null,
      studyLevel: p.studyLevel ?? null,
      region: p.region ?? inst?.region ?? null,
      bio: p.bio ?? "",
      verified: Boolean(p.verifiedAt),
      verifiedAt: p.verifiedAt ? new Date(p.verifiedAt).toISOString() : null,
      isModerator: Boolean(p.isModerator),
      showRealName: Boolean(p.showRealName),
      recruiterOptIn: isUnder18 ? false : Boolean(p.recruiterOptIn),
      isUnder18,
      profilePublic: isUnder18 ? false : Boolean(p.profilePublic ?? true),
      deletedAt: null,
      createdAt: new Date(p.createdAt ?? Date.now()).toISOString(),
      updatedAt: new Date(p.updatedAt ?? Date.now()).toISOString(),
      fullName: user?.fullName ?? null,
    };
  };

  return {
    async findProfileByUserId(userId) {
      return hydrateProfile(profiles.find((p) => p.userId === userId) ?? null);
    },
    async findProfileByHandle(handle) {
      const p = profiles.find((x) => x.handle === handle.toLowerCase() && !x.deletedAt);
      if (!p) return null;
      const u = users.find((user) => user.id === p.userId);
      if (!u || u.status !== "ACTIVE") return null;
      return hydrateProfile(p);
    },
    async findInstitutionByEmailDomain(domain) {
      const hit = institutionDomains.find((d) => d.domain === domain.toLowerCase());
      if (!hit) return null;
      return institutions.find((i) => i.id === hit.institutionId) ?? null;
    },
    async findInstitutionById(id) {
      return institutions.find((i) => i.id === id) ?? null;
    },
    async upsertProfile(userId, data) {
      let row = profiles.find((p) => p.userId === userId);
      if (!row) {
        row = {
          userId,
          handle: data.handle,
          institutionId: data.institutionId ?? null,
          studyLevel: data.studyLevel ?? null,
          region: data.region ?? null,
          bio: data.bio ?? "",
          verifiedAt: data.verifiedAt ?? null,
          isModerator: Boolean(data.isModerator),
          showRealName: Boolean(data.showRealName),
          recruiterOptIn: Boolean(data.recruiterOptIn),
          isUnder18: Boolean(data.isUnder18),
          profilePublic: data.profilePublic === false ? false : true,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        profiles.push(row);
      } else {
        Object.assign(row, data, { updatedAt: new Date() });
      }
      return hydrateProfile(row);
    },

    async listRooms({ type = "all", userId, includeArchived = false }) {
      return rooms
        .filter((r) => (includeArchived || !r.isArchived) && (type === "all" || r.roomType === type))
        .map((r) => ({
          id: r.id,
          slug: r.slug,
          name: r.name,
          description: r.description ?? "",
          roomType: r.roomType,
          unitId: r.unitId ?? null,
          institutionId: r.institutionId ?? null,
          region: r.region ?? null,
          isArchived: Boolean(r.isArchived),
          memberCount: roomMembers.filter((m) => m.roomId === r.id).length,
          postCount: posts.filter((p) => p.roomId === r.id && p.status === "active").length,
          joined: roomMembers.some((m) => m.roomId === r.id && m.userId === userId),
          createdAt: new Date(r.createdAt ?? Date.now()).toISOString(),
        }));
    },
    async findRoomById(roomId) {
      const r = rooms.find((x) => x.id === roomId);
      if (!r) return null;
      return {
        id: r.id,
        slug: r.slug,
        name: r.name,
        description: r.description ?? "",
        roomType: r.roomType,
        unitId: r.unitId ?? null,
        institutionId: r.institutionId ?? null,
        region: r.region ?? null,
        isArchived: Boolean(r.isArchived),
        memberCount: roomMembers.filter((m) => m.roomId === r.id).length,
        postCount: posts.filter((p) => p.roomId === r.id && p.status === "active").length,
        joined: false,
        createdAt: new Date(r.createdAt ?? Date.now()).toISOString(),
      };
    },
    async joinRoom(roomId, userId) {
      if (!roomMembers.some((m) => m.roomId === roomId && m.userId === userId)) {
        roomMembers.push({ roomId, userId, joinedAt: new Date() });
      }
    },
    async leaveRoom(roomId, userId) {
      for (let i = roomMembers.length - 1; i >= 0; i -= 1) {
        if (roomMembers[i].roomId === roomId && roomMembers[i].userId === userId) {
          roomMembers.splice(i, 1);
        }
      }
    },

    async listPosts({ roomId, viewerId, limit = 60 }) {
      const isBlocked = (a, b) =>
        blocks.some((x) => (x.blockerId === a && x.blockedId === b) || (x.blockerId === b && x.blockedId === a));
      const allSources = await study.listSources();
      return posts
        .filter((p) => p.roomId === roomId && p.status === "active")
        .filter((p) => !p.authorId || !isBlocked(viewerId, p.authorId))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, limit)
        .map((p) => {
          const cp = profiles.find((x) => x.userId === p.authorId);
          const u = users.find((x) => x.id === p.authorId);
          const inst = cp?.institutionId ? institutions.find((i) => i.id === cp.institutionId) : null;
          const src = p.sourceId ? allSources.find((s) => s.id === p.sourceId) : null;
          const postReacts = reactions.filter((r) => r.postId === p.id);
          return {
            id: p.id,
            roomId: p.roomId,
            parentPostId: p.parentPostId ?? null,
            kind: p.kind,
            title: p.title ?? null,
            body: p.body,
            sourceId: p.sourceId ?? null,
            sourceLabel: src ? `${src.title} (${src.citation})` : null,
            authorId: p.authorId === viewerId ? "me" : p.authorId,
            authorHandle: cp?.handle ?? "student",
            authorRealName: !cp?.isUnder18 && cp?.showRealName ? (u?.fullName ?? null) : null,
            authorInstitution: inst?.name ?? null,
            authorStudyLevel: cp?.studyLevel ?? null,
            authorVerified: Boolean(cp?.verifiedAt),
            helpfulCount: postReacts.filter((r) => r.reaction === "helpful").length,
            insightfulCount: postReacts.filter((r) => r.reaction === "insightful").length,
            myReactions: postReacts.filter((r) => r.userId === viewerId).map((r) => r.reaction),
            createdAt: new Date(p.createdAt).toISOString(),
          };
        });
    },
    async findPostById(postId) {
      const p = posts.find((x) => x.id === postId);
      if (!p) return null;
      const room = rooms.find((r) => r.id === p.roomId);
      return {
        id: p.id,
        room_id: p.roomId,
        room_unit_id: room?.unitId ?? null,
        author_id: p.authorId,
        status: p.status,
      };
    },
    async createPost(input) {
      const row = {
        ...input,
        status: "active",
        createdAt: new Date(),
      };
      posts.push(row);
      const list = await this.listPosts({ roomId: input.roomId, viewerId: input.authorId, limit: 20 });
      return list.find((p) => p.id === input.id) ?? null;
    },
    async updatePostStatus(postId, status) {
      const p = posts.find((x) => x.id === postId);
      if (p) p.status = status;
    },
    async togglePostReaction({ postId, userId, reaction }) {
      const idx = reactions.findIndex(
        (r) => r.postId === postId && r.userId === userId && r.reaction === reaction,
      );
      let active;
      if (idx >= 0) {
        reactions.splice(idx, 1);
        active = false;
      } else {
        reactions.push({ postId, userId, reaction, createdAt: new Date() });
        active = true;
      }
      const postReacts = reactions.filter((r) => r.postId === postId);
      return {
        active,
        helpfulCount: postReacts.filter((r) => r.reaction === "helpful").length,
        insightfulCount: postReacts.filter((r) => r.reaction === "insightful").length,
      };
    },

    async listBlocks(userId) {
      return blocks
        .filter((b) => b.blockerId === userId)
        .map((b) => ({
          userId: b.blockedId,
          handle: profiles.find((p) => p.userId === b.blockedId)?.handle ?? "student",
          createdAt: new Date(b.createdAt).toISOString(),
        }));
    },
    async addBlock(blockerId, blockedId) {
      if (!blocks.some((b) => b.blockerId === blockerId && b.blockedId === blockedId)) {
        blocks.push({ blockerId, blockedId, createdAt: new Date() });
      }
    },
    async removeBlock(blockerId, blockedId) {
      for (let i = blocks.length - 1; i >= 0; i -= 1) {
        if (blocks[i].blockerId === blockerId && blocks[i].blockedId === blockedId) {
          blocks.splice(i, 1);
        }
      }
    },
    async isBlockedEitherWay(userA, userB) {
      return blocks.some(
        (b) =>
          (b.blockerId === userA && b.blockedId === userB) ||
          (b.blockerId === userB && b.blockedId === userA),
      );
    },
    async createReport(input) {
      reports.push({ ...input, status: "open", createdAt: new Date() });
      return { id: input.id, status: "open" };
    },
    async listReputationByUser(userId) {
      const byUnit = new Map();
      for (const ev of reputationEvents.filter((e) => e.userId === userId)) {
        byUnit.set(ev.unitId, (byUnit.get(ev.unitId) ?? 0) + Number(ev.points));
      }
      return [...byUnit.entries()].map(([unitId, points]) => ({ unitId, points }));
    },
    async exportUserData(userId) {
      return {
        profile: await this.findProfileByUserId(userId),
        posts: posts.filter((p) => p.authorId === userId),
        reactions: reactions.filter((r) => r.userId === userId),
        blocks: await this.listBlocks(userId),
        reports: reports.filter((r) => r.reporterId === userId),
        challengeEntries: [],
        peerReviews: [],
        reputation: await this.listReputationByUser(userId),
      };
    },
    async anonymizeUserOnDelete(userId) {
      const p = profiles.find((x) => x.userId === userId);
      if (p) {
        p.bio = "";
        p.showRealName = false;
        p.recruiterOptIn = false;
        p.profilePublic = false;
        p.deletedAt = new Date();
      }
    },
    async getLeaderboards({ scope = "students", period = "weekly", unitId = "all", now = new Date() }) {
      const sinceMs = period === "weekly" ? now.getTime() - 7 * 86_400_000 : 0;
      const unitFilter = unitId && unitId !== "all" ? unitId : null;
      const today = now.toISOString().slice(0, 10);
      const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);

      const eligible = profiles.filter((p) => {
        const u = users.find((x) => x.id === p.userId);
        return p.verifiedAt && !p.isUnder18 && p.profilePublic !== false && !p.deletedAt && u?.status === "ACTIVE";
      });

      const rows = eligible.map((p) => {
        const inst = institutions.find((i) => i.id === p.institutionId);
        let mootCount = 0;
        for (const s of ai?._mootSessions?.values() ?? []) {
          if (
            s.userId === p.userId &&
            s.status === "complete" &&
            (!unitFilter || s.unitId === unitFilter) &&
            Date.parse(s.updatedAt ?? s.createdAt ?? now.toISOString()) >= sinceMs
          ) {
            mootCount += 1;
          }
        }
        for (const g of study._tables?.groups?.values() ?? []) {
          if (unitFilter && g.unitId !== unitFilter) continue;
          for (const m of g.moots ?? []) {
            if (m.status !== "complete") continue;
            if (m.seatAppellant === p.userId || m.seatRespondent === p.userId) {
              mootCount += 1;
            }
          }
        }
        const quizCorrect = (study._tables?.quizAttempts ?? []).filter(
          (a) =>
            a.userId === p.userId &&
            a.correct &&
            (!unitFilter || a.unitId === unitFilter) &&
            new Date(a.createdAt ?? now).getTime() >= sinceMs,
        ).length;
        const iracCount = (study._tables?.iracAttempts ?? []).filter(
          (a) =>
            a.userId === p.userId &&
            (!unitFilter || a.unitId === unitFilter) &&
            new Date(a.createdAt ?? now).getTime() >= sinceMs,
        ).length;
        const dates = [...(study._tables?.activityDays?.get(p.userId) ?? [])].sort().reverse();
        const streakDays = computeStreakDays(dates, today, yesterday);
        const points = mootCount * 15 + iracCount * 10 + quizCorrect * 2 + streakDays * 3;
        return {
          id: p.handle,
          label: `@${p.handle}`,
          institutionId: p.institutionId ?? inst?.id ?? "unknown",
          institutionName: inst?.name ?? "Kenyan Law School",
          studyLevel: p.studyLevel ?? "LLB_1",
          points,
          mootCount,
          quizCorrect,
          iracCount,
          streakDays,
        };
      });

      if (scope === "universities") {
        const byInst = new Map();
        for (const r of rows) {
          const prev = byInst.get(r.institutionId) ?? {
            id: r.institutionId,
            label: r.institutionName,
            institutionName: r.institutionName,
            points: 0,
            mootCount: 0,
            quizCorrect: 0,
            iracCount: 0,
            streakDays: 0,
          };
          prev.points += r.points;
          prev.mootCount += r.mootCount;
          prev.quizCorrect += r.quizCorrect;
          prev.iracCount += r.iracCount;
          prev.streakDays = Math.max(prev.streakDays, r.streakDays);
          byInst.set(r.institutionId, prev);
        }
        return [...byInst.values()]
          .sort((a, b) => b.points - a.points || a.label.localeCompare(b.label))
          .slice(0, 50)
          .map((row, idx) => ({ rank: idx + 1, ...row }));
      }

      return rows
        .sort((a, b) => b.points - a.points || a.label.localeCompare(b.label))
        .slice(0, 50)
        .map(({ institutionId: _i, ...rest }, idx) => ({ rank: idx + 1, ...rest }));
    },

    async grantReputation(input) {
      const existing = reputationEvents.find(
        (e) =>
          e.userId === input.userId &&
          e.sourceType === input.sourceType &&
          e.sourceRefId === input.sourceRefId,
      );
      if (existing) {
        existing.points = input.points;
      } else {
        reputationEvents.push({ ...input, createdAt: new Date() });
      }
    },
    async revokeReputation(input) {
      for (let i = reputationEvents.length - 1; i >= 0; i -= 1) {
        const e = reputationEvents[i];
        if (
          e.userId === input.userId &&
          e.sourceType === input.sourceType &&
          e.sourceRefId === input.sourceRefId
        ) {
          reputationEvents.splice(i, 1);
        }
      }
    },
    async listChallenges(viewerId, now = new Date()) {
      const briefs = await study.listBriefs();
      const mapEntry = (e) => {
        const cp = profiles.find((x) => x.userId === e.userId);
        const inst = cp?.institutionId ? institutions.find((i) => i.id === cp.institutionId) : null;
        const votes = challengeVotes.filter((v) => v.entryId === e.id);
        return {
          id: e.id,
          challengeId: e.challengeId,
          authorHandle: cp?.handle ?? "student",
          authorInstitution: inst?.name ?? null,
          answerText: e.answerText,
          iracScore: Number(e.iracScore),
          iracOutOf: Number(e.iracOutOf),
          iracBand: e.iracBand,
          isFeatured: Boolean(e.isFeatured),
          voteCount: votes.length,
          myVote: votes.some((v) => v.voterId === viewerId),
          createdAt: new Date(e.createdAt).toISOString(),
        };
      };
      return challenges
        .slice()
        .sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime())
        .map((c) => {
          const brief = briefs.find((b) => b.id === c.briefId);
          const startsAt = new Date(c.startsAt);
          const endsAt = new Date(c.endsAt);
          const status = c.cancelled
            ? "cancelled"
            : now < startsAt
              ? "scheduled"
              : now <= endsAt
                ? "active"
                : "closed";
          const mine = challengeEntries.find(
            (e) => e.challengeId === c.id && e.userId === viewerId && e.status !== "hidden",
          );
          return {
            id: c.id,
            briefId: c.briefId,
            briefName: brief?.caseName ?? null,
            briefCitation: brief?.citation ?? null,
            unitId: c.unitId,
            title: c.title,
            prompt: c.prompt,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            cancelled: Boolean(c.cancelled),
            status,
            entryCount: challengeEntries.filter((e) => e.challengeId === c.id && e.status !== "hidden").length,
            myEntry: mine ? mapEntry(mine) : null,
          };
        });
    },
    async getChallengeDetail(challengeId, viewerId, now = new Date()) {
      const list = await this.listChallenges(viewerId, now);
      const challenge = list.find((c) => c.id === challengeId);
      if (!challenge) return null;
      const isBlocked = (a, b) =>
        blocks.some((x) => (x.blockerId === a && x.blockedId === b) || (x.blockerId === b && x.blockedId === a));
      const entries = challengeEntries
        .filter((e) => e.challengeId === challengeId && e.status !== "hidden" && !isBlocked(viewerId, e.userId))
        .map((e) => {
          const cp = profiles.find((x) => x.userId === e.userId);
          const inst = cp?.institutionId ? institutions.find((i) => i.id === cp.institutionId) : null;
          const votes = challengeVotes.filter((v) => v.entryId === e.id);
          return {
            id: e.id,
            challengeId: e.challengeId,
            authorHandle: cp?.handle ?? "student",
            authorInstitution: inst?.name ?? null,
            answerText: e.answerText,
            iracScore: Number(e.iracScore),
            iracOutOf: Number(e.iracOutOf),
            iracBand: e.iracBand,
            isFeatured: Boolean(e.isFeatured),
            voteCount: votes.length,
            myVote: votes.some((v) => v.voterId === viewerId),
            createdAt: new Date(e.createdAt).toISOString(),
          };
        })
        .sort(
          (a, b) =>
            Number(b.isFeatured) - Number(a.isFeatured) ||
            b.voteCount - a.voteCount ||
            b.iracScore - a.iracScore,
        );
      return { ...challenge, entries };
    },
    async upsertChallengeEntry(input) {
      const existing = challengeEntries.find(
        (e) => e.challengeId === input.challengeId && e.userId === input.userId,
      );
      if (existing) {
        Object.assign(existing, input);
      } else {
        challengeEntries.push({ ...input, isFeatured: false, status: "active", createdAt: new Date() });
      }
      const detail = await this.getChallengeDetail(input.challengeId, input.userId);
      return detail?.myEntry ?? null;
    },
    async findChallengeEntryById(entryId) {
      const e = challengeEntries.find((x) => x.id === entryId && x.status !== "hidden");
      if (!e) return null;
      const c = challenges.find((x) => x.id === e.challengeId);
      return {
        id: e.id,
        challenge_id: e.challengeId,
        user_id: e.userId,
        unit_id: c?.unitId ?? "contract",
      };
    },
    async toggleChallengeVote(entryId, voterId) {
      const idx = challengeVotes.findIndex((v) => v.entryId === entryId && v.voterId === voterId);
      let voted;
      if (idx >= 0) {
        challengeVotes.splice(idx, 1);
        voted = false;
      } else {
        challengeVotes.push({ entryId, voterId, createdAt: new Date() });
        voted = true;
      }
      return {
        voted,
        voteCount: challengeVotes.filter((v) => v.entryId === entryId).length,
      };
    },
    async listPeerReviews(viewerId) {
      const isBlocked = (a, b) =>
        blocks.some((x) => (x.blockerId === a && x.blockedId === b) || (x.blockerId === b && x.blockedId === a));
      return peerReviews
        .filter(
          (pr) =>
            pr.authorId === viewerId ||
            pr.reviewerId === viewerId ||
            (pr.status === "open" && !isBlocked(viewerId, pr.authorId)),
        )
        .map((pr) => ({
          id: pr.id,
          unitId: pr.unitId,
          paperId: pr.paperId ?? null,
          questionText: pr.questionText,
          answerText: pr.answerText,
          authorHandle: profiles.find((p) => p.userId === pr.authorId)?.handle ?? "student",
          reviewerHandle: pr.reviewerId
            ? (profiles.find((p) => p.userId === pr.reviewerId)?.handle ?? "student")
            : null,
          peerFeedback: pr.peerFeedback ?? null,
          peerScore: pr.peerScore ?? null,
          aiReview: pr.aiReview ?? null,
          status: pr.status,
          isMine: pr.authorId === viewerId,
          isMyClaim: pr.reviewerId === viewerId,
          createdAt: new Date(pr.createdAt).toISOString(),
          reviewedAt: pr.reviewedAt ? new Date(pr.reviewedAt).toISOString() : null,
        }));
    },
    async findPeerReviewById(id) {
      const pr = peerReviews.find((x) => x.id === id);
      if (!pr) return null;
      return {
        id: pr.id,
        unit_id: pr.unitId,
        paper_id: pr.paperId ?? null,
        question_text: pr.questionText,
        answer_text: pr.answerText,
        author_id: pr.authorId,
        reviewer_id: pr.reviewerId ?? null,
        status: pr.status,
      };
    },
    async createPeerReview(input) {
      peerReviews.unshift({
        ...input,
        reviewerId: null,
        peerFeedback: null,
        peerScore: null,
        aiReview: null,
        status: "open",
        createdAt: new Date(),
        reviewedAt: null,
      });
      const list = await this.listPeerReviews(input.authorId);
      return list.find((x) => x.id === input.id) ?? null;
    },
    async claimPeerReview(id, reviewerId) {
      const pr = peerReviews.find((x) => x.id === id);
      if (!pr || pr.status !== "open" || pr.authorId === reviewerId) return false;
      pr.status = "claimed";
      pr.reviewerId = reviewerId;
      return true;
    },
    async submitPeerReview(input) {
      const pr = peerReviews.find((x) => x.id === input.id);
      if (pr && pr.reviewerId === input.reviewerId && pr.status === "claimed") {
        pr.status = "reviewed";
        pr.peerFeedback = input.peerFeedback;
        pr.peerScore = input.peerScore;
        pr.aiReview = input.aiReview;
        pr.reviewedAt = new Date();
      }
      const list = await this.listPeerReviews(input.reviewerId);
      return list.find((x) => x.id === input.id) ?? null;
    },
    async getMatchmakingStatus(userId) {
      const q = mootQueue.find((x) => x.userId === userId);
      if (!q || q.status === "cancelled") return { state: "idle" };
      if (q.status === "matched" && q.matchId) {
        const m = mootMatches.find((x) => x.id === q.matchId);
        if (m) {
          const amAppellant = m.appellantId === userId;
          const oppId = amAppellant ? m.respondentId : m.appellantId;
          const oppProf = profiles.find((p) => p.userId === oppId);
          const oppInst = oppProf?.institutionId
            ? institutions.find((i) => i.id === oppProf.institutionId)
            : null;
          return {
            state: "matched",
            unitId: m.unitId,
            preferredSide: q.preferredSide,
            groupId: m.groupId,
            mootId: m.mootId,
            opponentHandle: oppProf?.handle ?? "opponent",
            opponentInstitution: oppInst?.name ?? null,
          };
        }
      }
      return { state: "waiting", unitId: q.unitId, preferredSide: q.preferredSide };
    },
    async joinMatchmakingQueue(input) {
      const compat = mootQueue.find(
        (c) =>
          c.status === "waiting" &&
          c.unitId === input.unitId &&
          c.userId !== input.userId &&
          (!c.institutionId || !input.institutionId || c.institutionId !== input.institutionId) &&
          (input.preferredSide === "any" ||
            c.preferredSide === "any" ||
            c.preferredSide !== input.preferredSide),
      );

      if (compat) {
        const appellantId =
          input.preferredSide === "appellant" || compat.preferredSide === "respondent"
            ? input.userId
            : compat.userId;
        const respondentId = appellantId === input.userId ? compat.userId : input.userId;
        const group = await study.createGroup({
          id: randomUUID(),
          name: `Cross-Campus Moot · ${input.problem.title.slice(0, 60)}`,
          unitId: input.unitId,
          inviteCode: input.inviteCode,
          ownerId: appellantId,
        });
        await study.joinGroupByCode(input.inviteCode, respondentId);
        const withMoot = await study.startGroupMoot({
          groupId: group.id,
          problemId: input.problem.id,
          title: input.problem.title,
          issue: input.problem.issue,
          userId: appellantId,
        });
        const mootId = withMoot.moots[0].id;
        await study.setGroupMootSeat(group.id, mootId, "appellant", appellantId, appellantId);
        await study.setGroupMootSeat(group.id, mootId, "respondent", respondentId, appellantId);
        await study.beginGroupMoot(group.id, mootId, appellantId);

        const matchId = randomUUID();
        mootMatches.push({
          id: matchId,
          unitId: input.unitId,
          groupId: group.id,
          mootId,
          appellantId,
          respondentId,
          status: "active",
        });
        compat.status = "matched";
        compat.matchId = matchId;

        const existingMine = mootQueue.find((x) => x.userId === input.userId);
        if (existingMine) {
          Object.assign(existingMine, {
            institutionId: input.institutionId,
            unitId: input.unitId,
            preferredSide: input.preferredSide,
            status: "matched",
            matchId,
          });
        } else {
          mootQueue.push({
            id: randomUUID(),
            userId: input.userId,
            institutionId: input.institutionId,
            unitId: input.unitId,
            preferredSide: input.preferredSide,
            status: "matched",
            matchId,
          });
        }
      } else {
        const existingMine = mootQueue.find((x) => x.userId === input.userId);
        if (existingMine) {
          Object.assign(existingMine, {
            institutionId: input.institutionId,
            unitId: input.unitId,
            preferredSide: input.preferredSide,
            status: "waiting",
            matchId: null,
          });
        } else {
          mootQueue.push({
            id: randomUUID(),
            userId: input.userId,
            institutionId: input.institutionId,
            unitId: input.unitId,
            preferredSide: input.preferredSide,
            status: "waiting",
            matchId: null,
          });
        }
      }
      return this.getMatchmakingStatus(input.userId);
    },
    async leaveMatchmakingQueue(userId) {
      const existingMine = mootQueue.find((x) => x.userId === userId);
      if (existingMine) {
        existingMine.status = "cancelled";
        existingMine.matchId = null;
      }
      return { state: "idle" };
    },
    async recordMatchedMootResult(mootId, winner) {
      const m = mootMatches.find((x) => x.mootId === mootId);
      if (!m) return;
      m.status = "completed";
      const appPts = winner === "appellant" ? 15 : winner === "draw" ? 10 : 8;
      const respPts = winner === "respondent" ? 15 : winner === "draw" ? 10 : 8;
      if (m.appellantId) {
        await this.grantReputation({
          userId: m.appellantId,
          unitId: m.unitId,
          sourceType: "moot",
          sourceRefId: `${mootId}:app`,
          points: appPts,
        });
      }
      if (m.respondentId) {
        await this.grantReputation({
          userId: m.respondentId,
          unitId: m.unitId,
          sourceType: "moot",
          sourceRefId: `${mootId}:resp`,
          points: respPts,
        });
      }
    },
    async listReports() {
      return reports.map((r) => ({
        id: r.id,
        targetType: r.targetType,
        targetId: r.targetId,
        targetUserId: r.targetUserId ?? null,
        reason: r.reason,
        notes: r.notes ?? "",
        status: r.status,
        reporterHandle: profiles.find((p) => p.userId === r.reporterId)?.handle ?? null,
        reviewerNote: r.reviewerNote ?? null,
        actionTaken: r.actionTaken ?? null,
        createdAt: new Date(r.createdAt).toISOString(),
        resolvedAt: r.resolvedAt ? new Date(r.resolvedAt).toISOString() : null,
      }));
    },
    async reviewReport(input) {
      const r = reports.find((x) => x.id === input.id);
      if (!r) return null;
      r.status = input.status;
      r.reviewerId = input.reviewerId;
      r.reviewerNote = input.reviewerNote;
      r.actionTaken = input.actionTaken;
      r.resolvedAt =
        input.status === "resolved" || input.status === "dismissed" ? new Date() : null;
      if (input.actionTaken === "hide_post" && r.targetType === "post") {
        const p = posts.find((x) => x.id === r.targetId);
        if (p) p.status = "hidden";
      } else if (input.actionTaken === "remove_post" && r.targetType === "post") {
        const p = posts.find((x) => x.id === r.targetId);
        if (p) p.status = "removed";
      } else if (input.actionTaken === "hide_entry" && r.targetType === "challenge_entry") {
        const e = challengeEntries.find((x) => x.id === r.targetId);
        if (e) e.status = "hidden";
      } else if (input.actionTaken === "suspend_profile" && r.targetUserId) {
        const cp = profiles.find((x) => x.userId === r.targetUserId);
        if (cp) cp.profilePublic = false;
      }
      const list = await this.listReports();
      return list.find((x) => x.id === input.id) ?? null;
    },
    async createRoom(input) {
      rooms.push({ ...input, isArchived: false, createdAt: new Date() });
      return this.findRoomById(input.id);
    },
    async updateRoom(roomId, patch) {
      const r = rooms.find((x) => x.id === roomId);
      if (!r) return null;
      Object.assign(r, patch);
      return this.findRoomById(roomId);
    },
    async createChallenge(input) {
      challenges.push({ ...input, cancelled: false, createdAt: new Date() });
      return this.getChallengeDetail(input.id, input.createdBy);
    },
    async updateChallenge(id, patch, actorId) {
      const c = challenges.find((x) => x.id === id);
      if (!c) return null;
      const { featuredEntryId, ...rest } = patch;
      Object.assign(c, rest);
      if (featuredEntryId) {
        for (const e of challengeEntries) {
          if (e.challengeId === id) e.isFeatured = e.id === featuredEntryId;
        }
      }
      return this.getChallengeDetail(id, actorId);
    },
    async setModerator(userId, isModerator) {
      const p = profiles.find((x) => x.userId === userId);
      if (p) p.isModerator = Boolean(isModerator);
      return this.findProfileByUserId(userId);
    },
    _tables: {
      institutionDomains,
      profiles,
      rooms,
      roomMembers,
      posts,
      reactions,
      blocks,
      reports,
      reputationEvents,
      challenges,
      challengeEntries,
      challengeVotes,
      peerReviews,
      mootQueue,
      mootMatches,
    },
  };
}
