import { z } from "zod";

const uuidOrId = (name = "id") => z.object({ [name]: z.string().trim().min(1).max(80) });

export const roomIdParamSchema = uuidOrId("roomId");
export const postIdParamSchema = uuidOrId("postId");
export const userIdParamSchema = uuidOrId("userId");
export const handleParamSchema = z.object({
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,30}$/, "Handle must be 3–30 lowercase letters, numbers, or underscores."),
});

export const STUDY_LEVELS = ["LLB_1", "LLB_2", "LLB_3", "LLB_4", "KSL_ATP"];

export const updateProfileSchema = z
  .object({
    handle: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_]{3,30}$/, "Handle must be 3–30 lowercase letters, numbers, or underscores.")
      .optional(),
    studyLevel: z.enum(["LLB_1", "LLB_2", "LLB_3", "LLB_4", "KSL_ATP"]).optional(),
    region: z.string().trim().min(2).max(64).optional(),
    bio: z.string().trim().max(300).optional(),
    showRealName: z.boolean().optional(),
    recruiterOptIn: z.boolean().optional(),
    isUnder18: z.boolean().optional(),
    profilePublic: z.boolean().optional(),
  })
  .strict();

export const listRoomsQuerySchema = z.object({
  type: z.enum(["all", "unit", "campus", "region"]).default("all"),
});

export const createPostSchema = z
  .object({
    kind: z.enum(["question", "discussion", "resource"]).default("discussion"),
    title: z.string().trim().max(180).optional(),
    body: z.string().trim().min(5, "Write at least a short sentence.").max(4000),
    sourceId: z.string().trim().min(1).max(64).optional(),
    parentPostId: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

export const reactPostSchema = z
  .object({
    reaction: z.enum(["helpful", "insightful"]),
  })
  .strict();

export const createReportSchema = z
  .object({
    targetType: z.enum(["post", "profile", "challenge_entry"]),
    targetId: z.string().trim().min(1).max(80),
    reason: z.enum(["harassment", "spam_contact", "misinformation", "off_topic", "other"]),
    notes: z.string().trim().max(500).default(""),
  })
  .strict();

// M2: Leaderboards
export const leaderboardQuerySchema = z.object({
  scope: z.enum(["students", "universities"]).default("students"),
  period: z.enum(["weekly", "all_time"]).default("weekly"),
  unitId: z.string().trim().min(1).max(64).default("all"),
});

// M3: Case of the Week
export const challengeIdParamSchema = uuidOrId("id");
export const challengeEntryVoteParamSchema = z.object({
  id: z.string().trim().min(1).max(80),
  entryId: z.string().trim().min(1).max(80),
});

export const submitChallengeEntrySchema = z
  .object({
    answerText: z
      .string()
      .trim()
      .min(40, "Write at least a few sentences in IRAC form.")
      .max(20_000),
  })
  .strict();

// M4: Peer IRAC Review
export const peerReviewIdParamSchema = uuidOrId("id");

export const createPeerReviewSchema = z
  .object({
    unitId: z.string().trim().min(1).max(64).default("contract"),
    paperId: z.string().trim().max(64).optional(),
    questionText: z.string().trim().min(10).max(2000),
    answerText: z.string().trim().min(40).max(20_000),
  })
  .strict();

export const submitPeerReviewSchema = z
  .object({
    peerFeedback: z.string().trim().min(15, "Write helpful feedback for your peer.").max(4000),
    peerScore: z.number().int().min(0).max(25),
  })
  .strict();

// M5: Live Moot Matchmaking
export const joinMatchmakingSchema = z
  .object({
    unitId: z.string().trim().min(1).max(64).default("contract"),
    preferredSide: z.enum(["appellant", "respondent", "any"]).default("any"),
  })
  .strict();

// M6: Admin Connect management
export const reportIdParamSchema = uuidOrId("id");

export const reviewConnectReportSchema = z
  .object({
    status: z.enum(["in_review", "resolved", "dismissed"]),
    reviewerNote: z.string().trim().max(500).optional().default(""),
    actionTaken: z
      .enum(["none", "hide_post", "remove_post", "hide_entry", "suspend_profile"])
      .optional()
      .default("none"),
  })
  .strict();

export const createConnectRoomSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(300).default(""),
    roomType: z.enum(["unit", "campus", "region"]),
    unitId: z.string().trim().max(64).optional(),
    institutionId: z.string().trim().max(36).optional(),
    region: z.string().trim().max(64).optional(),
  })
  .strict();

export const updateConnectRoomSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(300).optional(),
    isArchived: z.boolean().optional(),
  })
  .strict();

export const createConnectChallengeSchema = z
  .object({
    briefId: z.string().trim().min(1).max(64),
    title: z.string().trim().min(4).max(200),
    prompt: z.string().trim().min(10).max(4000),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
  })
  .strict();

export const updateConnectChallengeSchema = z
  .object({
    title: z.string().trim().min(4).max(200).optional(),
    prompt: z.string().trim().min(10).max(4000).optional(),
    startsAt: z.string().datetime().optional(),
    endsAt: z.string().datetime().optional(),
    cancelled: z.boolean().optional(),
    featuredEntryId: z.string().trim().max(80).optional(),
  })
  .strict();

export const setModeratorSchema = z
  .object({
    isModerator: z.boolean(),
  })
  .strict();
