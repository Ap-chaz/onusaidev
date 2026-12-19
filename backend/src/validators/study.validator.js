import { z } from "zod";

const idParam = (name = "id") => z.object({ [name]: z.string().trim().min(1).max(80) });

export const unitIdParamSchema = idParam("unitId");
export const briefIdParamSchema = idParam("id");
export const graphIdParamSchema = idParam("id");
export const sourceIdParamSchema = idParam("sourceId");
export const noteIdParamSchema = idParam("id");
export const flashcardIdParamSchema = idParam("id");
export const groupIdParamSchema = idParam("groupId");
export const paperIdParamSchema = idParam("id");

export const overridePastPaperSolutionSchema = z.object({
  solution: z
    .string()
    .trim()
    .min(20, "Solution must be at least 20 characters.")
    .max(50_000, "Solution is too long."),
});

export const addNoteSchema = z.object({
  targetId: z.string().trim().min(1, "Select a target.").max(64),
  body: z.string().trim().min(1, "Write something before saving the note.").max(4000),
});

export const quizQuerySchema = z.object({
  unit: z.string().trim().min(1).max(64).default("all"),
});

export const submitQuizSchema = z.object({
  questionId: z.string().trim().min(1).max(64),
  optionId: z.string().trim().max(16).optional(),
  answerText: z.string().trim().max(4000).optional(),
});

export const reviewIracSchema = z.object({
  paperId: z.string().trim().max(64).optional(),
  questionText: z.string().trim().max(2000).default(""),
  unitId: z.string().trim().min(1).max(64).default("contract"),
  answer: z.string().trim().max(20_000).default(""),
});

export const rateFlashcardSchema = z.object({
  rating: z.enum(["again", "hard", "good", "easy"]),
});

export const createFlashcardSchema = z.object({
  unitId: z.string().trim().min(1).max(64),
  front: z.string().trim().min(1, "Add a front and a ratio to create a card.").max(1000),
  ratio: z.string().trim().min(1, "Add a front and a ratio to create a card.").max(3000),
  section: z.string().trim().max(200).optional(),
  citation: z.string().trim().max(240).optional().default(""),
});

export const flashcardsFromAnswerSchema = z.object({
  messageId: z.string().trim().min(1).max(100),
  sourceIds: z.array(z.string().trim().min(1).max(64)).max(25).optional(),
});

export const noteFromAnswerSchema = z.object({
  messageId: z.string().trim().min(1).max(100),
  title: z.string().trim().max(180).optional(),
});

export const flashcardsFromBriefSchema = z.object({
  briefId: z.string().trim().min(1).max(64),
});

export const createGroupSchema = z.object({
  name: z.string().trim().min(1, "Give your study group a name.").max(160),
  unitId: z.string().trim().min(1).max(64),
});

export const joinGroupSchema = z.object({
  code: z.string().trim().min(1, "Enter an invite code.").max(24),
});

export const transferGroupOwnerSchema = z.object({
  memberId: z.string().trim().min(1, "Choose another member to become the owner.").max(64),
});

export const groupReadingParamSchema = z.object({
  groupId: z.string().trim().min(1).max(36),
  itemId: z.string().trim().min(1).max(36),
});

export const addGroupReadingSchema = z.object({
  title: z.string().trim().min(1).max(240),
});

export const addGroupNoteSchema = z.object({
  text: z.string().trim().min(1, "Write a note first.").max(4000),
  briefId: z.string().trim().max(64).optional(),
});

export const postGroupMessageSchema = z
  .object({
    text: z.string().trim().max(4000).optional().default(""),
    sourceId: z.string().trim().max(64).optional(),
  })
  .refine((v) => v.text.length > 0 || Boolean(v.sourceId), {
    message: "Write a message or attach a source.",
  });

export const addGroupCardSchema = z.object({
  front: z.string().trim().min(1, "A card needs a question and an answer.").max(1000),
  back: z.string().trim().min(1, "A card needs a question and an answer.").max(3000),
});

export const groupCardParamSchema = z.object({
  groupId: z.string().trim().min(1).max(36),
  cardId: z.string().trim().min(1).max(36),
});

export const reviewGroupCardSchema = z.object({
  correct: z.boolean(),
});

export const startGroupMootSchema = z.object({
  problemId: z.string().trim().min(1).max(64),
});

export const groupMootParamSchema = z.object({
  groupId: z.string().trim().min(1).max(36),
  mootId: z.string().trim().min(1).max(36),
});

export const setGroupMootSeatSchema = z.object({
  seat: z.enum(["appellant", "respondent", "bench"]),
  memberId: z.string().trim().max(64).default(""),
});

export const submitGroupMootTurnSchema = z.object({
  text: z.string().trim().max(10_000).optional().default(""),
  demoDraft: z.boolean().optional().default(false),
});

export const submitGroupMootVerdictSchema = z.object({
  appellantScore: z.coerce.number().min(0).max(10),
  respondentScore: z.coerce.number().min(0).max(10),
  comment: z.string().trim().max(2000).optional().default(""),
  demoDraft: z.boolean().optional().default(false),
});

export const closeGroupMootSchema = z
  .object({
    draftSubmission: z.string().trim().max(10_000).optional(),
    draftVerdict: z
      .object({
        appellantScore: z.coerce.number().min(0).max(10),
        respondentScore: z.coerce.number().min(0).max(10),
        comment: z.string().trim().max(2000),
      })
      .optional(),
  })
  .optional()
  .default({});
