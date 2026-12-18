import { load, save } from "./store";
import { briefs as demoBriefs } from "./legalData";
import type {
  ConnectAdminReport,
  ConnectBlock,
  ConnectChallenge,
  ConnectChallengeEntry,
  ConnectLeaderboardEntry,
  ConnectMatchmakingStatus,
  ConnectPeerReviewItem,
  ConnectPost,
  ConnectProfile,
  ConnectPublicProfile,
  ConnectReaction,
  ConnectRoom,
  ConnectRoomType,
  CreateConnectPostRequest,
  CreateConnectReportRequest,
  UpdateConnectProfileRequest,
} from "@/types/api";

const KEY_PROFILE = "connect.profile";
const KEY_ROOMS = "connect.rooms";
const KEY_POSTS = "connect.posts";
const KEY_BLOCKS = "connect.blocks";

const DEFAULT_PROFILE: ConnectProfile = {
  userId: "me",
  handle: "wanjiku_llb2",
  realName: "Wanjiku Kamau",
  showRealName: false,
  institutionId: "jkuat",
  institutionName: "JKUAT Karen Campus",
  studyLevel: "LLB_2",
  region: "Nairobi",
  bio: "Contract & Constitutional Law student. Preparing for All-Kenya Moot.",
  verified: true,
  verifiedAt: new Date(Date.now() - 86400_000 * 5).toISOString(),
  isModerator: false,
  recruiterOptIn: false,
  isUnder18: false,
  profilePublic: true,
  totalPoints: 18,
  rank: "Pupil",
  unitReputation: [
    { unitId: "contract", points: 12, rank: "Pupil" },
    { unitId: "constitutional", points: 6, rank: "Pupil" },
  ],
  proAccess: true,
};

const DEFAULT_ROOMS: ConnectRoom[] = [
  {
    id: "room-contract",
    slug: "unit-contract",
    name: "Law of Contract",
    description: "Cross-campus discussion for Law of Contract.",
    roomType: "unit",
    unitId: "contract",
    isArchived: false,
    memberCount: 42,
    postCount: 2,
    joined: true,
    createdAt: new Date(Date.now() - 86400_000 * 7).toISOString(),
  },
  {
    id: "room-constitutional",
    slug: "unit-constitutional",
    name: "Constitutional Law",
    description: "Cross-campus discussion for Constitutional Law.",
    roomType: "unit",
    unitId: "constitutional",
    isArchived: false,
    memberCount: 38,
    postCount: 1,
    joined: false,
    createdAt: new Date(Date.now() - 86400_000 * 7).toISOString(),
  },
  {
    id: "room-uon",
    slug: "campus-uon",
    name: "University of Nairobi",
    description: "Students verified at University of Nairobi.",
    roomType: "campus",
    institutionId: "uon",
    isArchived: false,
    memberCount: 54,
    postCount: 0,
    joined: false,
    createdAt: new Date(Date.now() - 86400_000 * 7).toISOString(),
  },
  {
    id: "room-nairobi",
    slug: "region-nairobi",
    name: "Nairobi",
    description: "Law students across Nairobi campuses.",
    roomType: "region",
    region: "Nairobi",
    isArchived: false,
    memberCount: 67,
    postCount: 0,
    joined: true,
    createdAt: new Date(Date.now() - 86400_000 * 7).toISOString(),
  },
];

const DEFAULT_POSTS: ConnectPost[] = [
  {
    id: "cp-1",
    roomId: "room-contract",
    kind: "question",
    title: "Distinguishing Partridge v Crittenden and Carlill in exam problems",
    body: "When a shop advertises 'first 10 customers get 50% off', is the limiting number enough to turn an invitation to treat into a unilateral offer under Carlill?",
    sourceId: "carlill",
    sourceLabel: "Carlill v Carbolic Smoke Ball Co ([1893] 1 QB 256)",
    authorId: "u-strath-1",
    authorHandle: "omondi_strath",
    authorInstitution: "Strathmore University",
    authorStudyLevel: "LLB_2",
    authorVerified: true,
    helpfulCount: 6,
    insightfulCount: 3,
    myReactions: [],
    createdAt: new Date(Date.now() - 3600_000 * 3).toISOString(),
  },
  {
    id: "cp-2",
    roomId: "room-constitutional",
    kind: "discussion",
    title: "Why David Ndii rejected implied Basic Structure in Kenya",
    body: "Notice the Supreme Court held Article 255 already entrenches the Constitution's core clauses, unlike India where Parliament had no explicit referendum tiers.",
    sourceId: "david-ndii",
    sourceLabel: "David Ndii & others v Attorney General ([2022] eKLR)",
    authorId: "u-uon-1",
    authorHandle: "njeri_parklands",
    authorInstitution: "University of Nairobi",
    authorStudyLevel: "LLB_3",
    authorVerified: true,
    helpfulCount: 9,
    insightfulCount: 5,
    myReactions: ["helpful"],
    createdAt: new Date(Date.now() - 3600_000 * 6).toISOString(),
  },
];

function stripMockContacts(input: string): { text: string; removed: number } {
  let removed = 0;
  const hit = () => {
    removed += 1;
    return "[removed]";
  };
  const text = input
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, hit)
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, hit)
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, (m) => (m.replace(/\D/g, "").length >= 9 ? hit() : m));
  return { text: text.trim(), removed };
}

export const mockConnect = {
  getMyProfile(): ConnectProfile {
    return load<ConnectProfile>(KEY_PROFILE, DEFAULT_PROFILE);
  },

  updateMyProfile(patch: UpdateConnectProfileRequest): ConnectProfile {
    const current = this.getMyProfile();
    const isUnder18 = patch.isUnder18 ?? current.isUnder18;
    const next: ConnectProfile = {
      ...current,
      ...patch,
      bio: patch.bio !== undefined ? stripMockContacts(patch.bio).text : current.bio,
      isUnder18,
      recruiterOptIn: isUnder18 ? false : (patch.recruiterOptIn ?? current.recruiterOptIn),
      profilePublic: isUnder18 ? false : (patch.profilePublic ?? current.profilePublic),
    };
    return save(KEY_PROFILE, next);
  },

  verifyCampusProfile(): ConnectProfile {
    const current = this.getMyProfile();
    return save(KEY_PROFILE, {
      ...current,
      verified: true,
      verifiedAt: current.verifiedAt ?? new Date().toISOString(),
    });
  },

  getPublicProfile(handle: string): ConnectPublicProfile {
    const mine = this.getMyProfile();
    if (mine.handle === handle && !mine.isUnder18 && mine.profilePublic) {
      return {
        handle: mine.handle,
        ...(mine.showRealName && mine.realName ? { realName: mine.realName } : {}),
        institutionName: mine.institutionName ?? null,
        studyLevel: mine.studyLevel,
        region: mine.region ?? null,
        bio: mine.bio,
        verified: mine.verified,
        isModerator: mine.isModerator,
        totalPoints: mine.totalPoints,
        rank: mine.rank,
        unitReputation: mine.unitReputation,
      };
    }
    return {
      handle,
      institutionName: "University of Nairobi",
      studyLevel: "LLB_3",
      region: "Nairobi",
      bio: "Kenyan law student on Onus Connect.",
      verified: true,
      isModerator: false,
      totalPoints: 24,
      rank: "Junior Counsel",
      unitReputation: [{ unitId: "constitutional", points: 14, rank: "Pupil" }],
    };
  },

  listRooms(type: ConnectRoomType | "all" = "all"): ConnectRoom[] {
    const rooms = load<ConnectRoom[]>(KEY_ROOMS, DEFAULT_ROOMS);
    return type === "all" ? rooms : rooms.filter((r) => r.roomType === type);
  },

  joinRoom(roomId: string): { joined: boolean; roomId: string } {
    const rooms = this.listRooms("all").map((r) =>
      r.id === roomId
        ? { ...r, joined: true, memberCount: r.joined ? r.memberCount : r.memberCount + 1 }
        : r,
    );
    save(KEY_ROOMS, rooms);
    return { joined: true, roomId };
  },

  leaveRoom(roomId: string): { joined: boolean; roomId: string } {
    const rooms = this.listRooms("all").map((r) =>
      r.id === roomId
        ? { ...r, joined: false, memberCount: Math.max(0, r.memberCount - (r.joined ? 1 : 0)) }
        : r,
    );
    save(KEY_ROOMS, rooms);
    return { joined: false, roomId };
  },

  listPosts(roomId: string): ConnectPost[] {
    const blockedIds = new Set(this.listBlocks().map((b) => b.userId));
    return load<ConnectPost[]>(KEY_POSTS, DEFAULT_POSTS).filter(
      (p) => p.roomId === roomId && !blockedIds.has(p.authorId),
    );
  },

  createPost(
    roomId: string,
    input: CreateConnectPostRequest,
  ): { post: ConnectPost; strippedContactCount: number } {
    const prof = this.getMyProfile();
    const clean = stripMockContacts(input.body);
    const src = input.sourceId ? demoBriefs.find((s) => s.id === input.sourceId) : null;
    const post: ConnectPost = {
      id: `cp-${Date.now()}`,
      roomId,
      parentPostId: input.parentPostId ?? null,
      kind: input.kind,
      title: input.title ? stripMockContacts(input.title).text : null,
      body: clean.text,
      sourceId: src?.id ?? null,
      sourceLabel: src ? `${src.caseName} (${src.citation})` : null,
      authorId: "me",
      authorHandle: prof.handle,
      authorRealName: prof.showRealName && !prof.isUnder18 ? (prof.realName ?? null) : null,
      authorInstitution: prof.institutionName ?? null,
      authorStudyLevel: prof.studyLevel,
      authorVerified: prof.verified,
      helpfulCount: 0,
      insightfulCount: 0,
      myReactions: [],
      createdAt: new Date().toISOString(),
    };
    const posts = load<ConnectPost[]>(KEY_POSTS, DEFAULT_POSTS);
    save(KEY_POSTS, [post, ...posts]);
    return { post, strippedContactCount: clean.removed };
  },

  deletePost(postId: string): { removed: boolean } {
    const posts = load<ConnectPost[]>(KEY_POSTS, DEFAULT_POSTS).filter((p) => p.id !== postId);
    save(KEY_POSTS, posts);
    return { removed: true };
  },

  reactToPost(postId: string, reaction: ConnectReaction) {
    const posts = load<ConnectPost[]>(KEY_POSTS, DEFAULT_POSTS);
    let result = { postId, reaction, active: false, helpfulCount: 0, insightfulCount: 0 };
    const next = posts.map((p) => {
      if (p.id !== postId) return p;
      const has = p.myReactions.includes(reaction);
      const myReactions = has
        ? p.myReactions.filter((r) => r !== reaction)
        : [...p.myReactions, reaction];
      const helpfulCount =
        reaction === "helpful" ? p.helpfulCount + (has ? -1 : 1) : p.helpfulCount;
      const insightfulCount =
        reaction === "insightful" ? p.insightfulCount + (has ? -1 : 1) : p.insightfulCount;
      result = { postId, reaction, active: !has, helpfulCount, insightfulCount };
      return { ...p, myReactions, helpfulCount, insightfulCount };
    });
    save(KEY_POSTS, next);
    return result;
  },

  listBlocks(): ConnectBlock[] {
    return load<ConnectBlock[]>(KEY_BLOCKS, []);
  },

  blockUser(userId: string): { blocked: boolean; userId: string } {
    const list = this.listBlocks();
    if (!list.some((b) => b.userId === userId)) {
      save(KEY_BLOCKS, [
        { userId, handle: "student", createdAt: new Date().toISOString() },
        ...list,
      ]);
    }
    return { blocked: true, userId };
  },

  unblockUser(userId: string): { blocked: boolean; userId: string } {
    save(
      KEY_BLOCKS,
      this.listBlocks().filter((b) => b.userId !== userId),
    );
    return { blocked: false, userId };
  },

  createReport(_input: CreateConnectReportRequest) {
    return { id: `rep-${Date.now()}`, status: "open" };
  },

  getLeaderboards(
    scope: "students" | "universities" = "students",
    period: "weekly" | "all_time" = "weekly",
  ): ConnectLeaderboardEntry[] {
    const mult = period === "all_time" ? 3 : 1;
    if (scope === "universities") {
      return [
        {
          rank: 1,
          id: "uon",
          label: "University of Nairobi",
          institutionName: "University of Nairobi",
          points: 245 * mult,
          mootCount: 6 * mult,
          quizCorrect: 42 * mult,
          iracCount: 5 * mult,
          streakDays: 9,
        },
        {
          rank: 2,
          id: "strathmore",
          label: "Strathmore University",
          institutionName: "Strathmore University",
          points: 210 * mult,
          mootCount: 5 * mult,
          quizCorrect: 38 * mult,
          iracCount: 4 * mult,
          streakDays: 7,
        },
        {
          rank: 3,
          id: "jkuat",
          label: "JKUAT Karen Campus",
          institutionName: "JKUAT Karen Campus",
          points: 185 * mult,
          mootCount: 4 * mult,
          quizCorrect: 35 * mult,
          iracCount: 4 * mult,
          streakDays: 6,
        },
      ];
    }
    return [
      {
        rank: 1,
        id: "njeri_parklands",
        label: "@njeri_parklands",
        institutionName: "University of Nairobi",
        studyLevel: "LLB_3",
        points: 92 * mult,
        mootCount: 3 * mult,
        quizCorrect: 14 * mult,
        iracCount: 2 * mult,
        streakDays: 7,
      },
      {
        rank: 2,
        id: "omondi_strath",
        label: "@omondi_strath",
        institutionName: "Strathmore University",
        studyLevel: "LLB_2",
        points: 78 * mult,
        mootCount: 2 * mult,
        quizCorrect: 12 * mult,
        iracCount: 2 * mult,
        streakDays: 5,
      },
      {
        rank: 3,
        id: "wanjiku_llb2",
        label: "@wanjiku_llb2",
        institutionName: "JKUAT Karen Campus",
        studyLevel: "LLB_2",
        points: 64 * mult,
        mootCount: 2 * mult,
        quizCorrect: 10 * mult,
        iracCount: 1 * mult,
        streakDays: 4,
      },
    ];
  },

  listChallenges(): ConnectChallenge[] {
    return load<ConnectChallenge[]>("connect.challenges", [
      {
        id: "chal-1",
        briefId: "carlill",
        briefName: "Carlill v Carbolic Smoke Ball Co",
        briefCitation: "[1893] 1 QB 256",
        unitId: "contract",
        title: "Case of the Week: Unilateral Offers & Nairobi Retail Promos",
        prompt:
          "Apply Carlill v Carbolic Smoke Ball Co to a Kenyan supermarket offering Kshs. 10,000 to the first 50 shoppers who present a receipt over Kshs. 5,000.",
        startsAt: new Date(Date.now() - 86_400_000).toISOString(),
        endsAt: new Date(Date.now() + 6 * 86_400_000).toISOString(),
        cancelled: false,
        status: "active",
        entryCount: 1,
        myEntry: null,
        entries: [
          {
            id: "ce-1",
            challengeId: "chal-1",
            authorHandle: "omondi_strath",
            authorInstitution: "Strathmore University",
            answerText:
              "Issue: Whether the supermarket's promotion created a binding unilateral offer. Rule: Under Carlill v Carbolic Smoke Ball Co [1893] 1 QB 256, an advertisement with clear, definite terms accepted by performance binds the promisor. Application: Limiting to the first 50 shoppers removes the Partridge v Crittenden concern of infinite liability. Conclusion: Shoppers who qualify can enforce the Kshs. 10,000 reward.",
            iracScore: 21,
            iracOutOf: 25,
            iracBand: "A — Distinction",
            isFeatured: true,
            voteCount: 7,
            myVote: false,
            createdAt: new Date(Date.now() - 3600_000 * 5).toISOString(),
          },
        ],
      },
    ]);
  },

  getChallengeDetail(id: string): ConnectChallenge {
    const found = this.listChallenges().find((c) => c.id === id);
    if (!found) throw new Error("Challenge not found.");
    return found;
  },

  submitChallengeEntry(id: string, answerText: string) {
    const prof = this.getMyProfile();
    const entry: ConnectChallengeEntry = {
      id: `ce-${Date.now()}`,
      challengeId: id,
      authorHandle: prof.handle,
      authorInstitution: prof.institutionName ?? null,
      answerText,
      iracScore: 19,
      iracOutOf: 25,
      iracBand: "B — Merit",
      isFeatured: false,
      voteCount: 0,
      myVote: false,
      createdAt: new Date().toISOString(),
    };
    const next = this.listChallenges().map((c) =>
      c.id === id
        ? {
            ...c,
            entryCount: (c.entries?.length ?? 0) + 1,
            myEntry: entry,
            entries: [entry, ...(c.entries ?? []).filter((e) => e.authorHandle !== prof.handle)],
          }
        : c,
    );
    save("connect.challenges", next);
    return { entry, pointsAwarded: 10 };
  },

  voteChallengeEntry(challengeId: string, entryId: string) {
    let voted = false;
    let voteCount = 0;
    const next = this.listChallenges().map((c) => {
      if (c.id !== challengeId) return c;
      const entries = (c.entries ?? []).map((e) => {
        if (e.id !== entryId) return e;
        voted = !e.myVote;
        voteCount = e.voteCount + (voted ? 1 : -1);
        return { ...e, myVote: voted, voteCount };
      });
      return { ...c, entries };
    });
    save("connect.challenges", next);
    return { entryId, voted, voteCount };
  },

  listPeerReviews(): ConnectPeerReviewItem[] {
    return load<ConnectPeerReviewItem[]>("connect.peerReviews", [
      {
        id: "pr-1",
        unitId: "contract",
        questionText: "Advise whether a display of goods in a supermarket shelf is an offer.",
        answerText:
          "Issue: Whether displaying goods on a shelf constitutes an offer. Rule: Under Boots Cash Chemists [1953] 1 QB 401, shelf displays are invitations to treat; the offer is made at the till. Application: Therefore the shop is not bound until the cashier accepts. Conclusion: No contract on shelf pickup.",
        authorHandle: "omondi_strath",
        status: "open",
        isMine: false,
        isMyClaim: false,
        createdAt: new Date(Date.now() - 3600_000 * 2).toISOString(),
      },
    ]);
  },

  createPeerReview(input: { unitId: string; questionText: string; answerText: string }) {
    const prof = this.getMyProfile();
    const item: ConnectPeerReviewItem = {
      id: `pr-${Date.now()}`,
      unitId: input.unitId,
      questionText: stripMockContacts(input.questionText).text,
      answerText: stripMockContacts(input.answerText).text,
      authorHandle: prof.handle,
      status: "open",
      isMine: true,
      isMyClaim: false,
      createdAt: new Date().toISOString(),
    };
    save("connect.peerReviews", [item, ...this.listPeerReviews()]);
    return item;
  },

  claimPeerReview(id: string) {
    const prof = this.getMyProfile();
    const next = this.listPeerReviews().map((x) =>
      x.id === id
        ? { ...x, status: "claimed" as const, reviewerHandle: prof.handle, isMyClaim: true }
        : x,
    );
    save("connect.peerReviews", next);
    return next.find((x) => x.id === id)!;
  },

  submitPeerReview(id: string, input: { peerFeedback: string; peerScore: number }) {
    const next = this.listPeerReviews().map((x) =>
      x.id === id
        ? {
            ...x,
            status: "reviewed" as const,
            peerFeedback: stripMockContacts(input.peerFeedback).text,
            peerScore: input.peerScore,
            aiReview: {
              band: "B — Merit",
              score: 18,
              outOf: 25,
              components: [],
              missedAuthorities: [],
              modelOutline: [],
            },
            reviewedAt: new Date().toISOString(),
          }
        : x,
    );
    save("connect.peerReviews", next);
    return next.find((x) => x.id === id)!;
  },

  getMatchmakingStatus(): ConnectMatchmakingStatus {
    return load<ConnectMatchmakingStatus>("connect.matchmaking", { state: "idle" });
  },

  joinMatchmaking(input: {
    unitId: string;
    preferredSide: "appellant" | "respondent" | "any";
  }): ConnectMatchmakingStatus {
    const matched: ConnectMatchmakingStatus = {
      state: "matched",
      unitId: input.unitId,
      preferredSide: input.preferredSide,
      groupId: "g-demo-1",
      mootId: "m-demo-1",
      opponentHandle: "njeri_parklands",
      opponentInstitution: "University of Nairobi",
    };
    return save("connect.matchmaking", matched);
  },

  leaveMatchmaking(): ConnectMatchmakingStatus {
    return save("connect.matchmaking", { state: "idle" });
  },

  adminListReports(): ConnectAdminReport[] {
    return load<ConnectAdminReport[]>("connect.admin.reports", [
      {
        id: "crep-1",
        targetType: "post",
        targetId: "cp-1",
        reason: "spam_contact",
        notes: "Attempted to share phone number.",
        status: "open",
        reporterHandle: "njeri_parklands",
        createdAt: new Date(Date.now() - 3600_000).toISOString(),
      },
    ]);
  },

  adminReviewReport(
    id: string,
    input: {
      status: "in_review" | "resolved" | "dismissed";
      reviewerNote?: string;
      actionTaken?: string;
    },
  ): ConnectAdminReport {
    const next = this.adminListReports().map((r) =>
      r.id === id
        ? {
            ...r,
            status: input.status,
            reviewerNote: input.reviewerNote ?? null,
            actionTaken: input.actionTaken ?? "none",
            resolvedAt:
              input.status === "resolved" || input.status === "dismissed"
                ? new Date().toISOString()
                : null,
          }
        : r,
    );
    save("connect.admin.reports", next);
    return next.find((r) => r.id === id)!;
  },

  adminCreateRoom(input: {
    name: string;
    description: string;
    roomType: ConnectRoomType;
  }): ConnectRoom {
    const room: ConnectRoom = {
      id: `room-${Date.now()}`,
      slug: `${input.roomType}-${Date.now()}`,
      name: input.name,
      description: input.description,
      roomType: input.roomType,
      isArchived: false,
      memberCount: 0,
      postCount: 0,
      joined: false,
      createdAt: new Date().toISOString(),
    };
    save(KEY_ROOMS, [room, ...this.listRooms("all")]);
    return room;
  },

  adminUpdateRoom(roomId: string, patch: { isArchived?: boolean }): ConnectRoom {
    const next = this.listRooms("all").map((r) => (r.id === roomId ? { ...r, ...patch } : r));
    save(KEY_ROOMS, next);
    return next.find((r) => r.id === roomId)!;
  },

  adminCreateChallenge(input: {
    briefId: string;
    title: string;
    prompt: string;
    startsAt: string;
    endsAt: string;
  }): ConnectChallenge {
    const c: ConnectChallenge = {
      id: `chal-${Date.now()}`,
      briefId: input.briefId,
      unitId: "contract",
      title: input.title,
      prompt: input.prompt,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      cancelled: false,
      status: "active",
      entryCount: 0,
      myEntry: null,
      entries: [],
    };
    save("connect.challenges", [c, ...this.listChallenges()]);
    return c;
  },

  adminUpdateChallenge(id: string, patch: { cancelled?: boolean }): ConnectChallenge {
    const next = this.listChallenges().map((c) =>
      c.id === id
        ? { ...c, ...patch, status: patch.cancelled ? ("cancelled" as const) : c.status }
        : c,
    );
    save("connect.challenges", next);
    return next.find((c) => c.id === id)!;
  },
};
