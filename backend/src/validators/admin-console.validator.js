import { z } from "zod";

const nonEmptyTrimmed = (label) =>
  z.string({ error: `${label} is required.` }).trim().min(1, `${label} cannot be empty.`);

const optionalSourceUrl = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v === "" ? undefined : v))
  .refine(
    (v) => v === undefined || /^https?:\/\/.+/i.test(v),
    "Source URL must start with http:// or https://.",
  );

export const documentIdParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
});

export const createDocumentSchema = z.object({
  title: nonEmptyTrimmed("Title").max(240),
  type: z.enum(["case", "statute", "constitution", "theory", "regulation", "other"]),
  unitId: nonEmptyTrimmed("Unit").max(64),
  citation: nonEmptyTrimmed("Citation").max(200),
  courtOrBody: nonEmptyTrimmed("Court or body").max(160),
  year: z.coerce
    .number()
    .int()
    .min(1800, "Year must be 1800 or later.")
    .max(2100, "Year cannot exceed 2100."),
  licenceNote: nonEmptyTrimmed("Licence note").max(300),
  sourceUrl: optionalSourceUrl,
});

export const updateDocumentSchema = z.object({
  title: z.string().trim().min(1, "title cannot be empty.").max(240).optional(),
  unitId: z.string().trim().min(1, "unitId cannot be empty.").max(64).optional(),
  citation: z.string().trim().min(1, "citation cannot be empty.").max(200).optional(),
  courtOrBody: z.string().trim().min(1, "courtOrBody cannot be empty.").max(160).optional(),
  year: z.coerce.number().int().min(1800).max(2100).optional(),
  licenceNote: z.string().trim().min(1, "licenceNote cannot be empty.").max(300).optional(),
  sourceUrl: optionalSourceUrl,
  status: z.enum(["indexed", "pending_review", "retired", "archived"]).optional(),
  treatment: z.enum(["good_law", "followed", "distinguished", "overruled"]).nullable().optional(),
  markChecked: z.boolean().optional(),
  note: z.string().trim().max(400).optional(),
});

export const flagIdParamSchema = z.object({
  id: z.string().uuid("Invalid flag ID."),
});

export const reviewFlagSchema = z
  .object({
    status: z.enum(["open", "resolved"]),
    reviewerNote: z.string().trim().max(1000).optional().default(""),
    addToEval: z.boolean().optional(),
    classification: z.enum(["corpus_error", "ai_error", "student_error", "other"]).optional(),
    assigneeId: z.string().trim().max(36).optional(),
  })
  .refine(
    (v) => v.status !== "resolved" || v.reviewerNote.length > 0,
    { message: "Reviewer note is required.", path: ["reviewerNote"] },
  );

export const inviteUserSchema = z.object({
  name: nonEmptyTrimmed("Name").max(160),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(191),
  role: z.enum(["student", "lecturer", "admin"]),
  institution: z.string().trim().max(160).optional().default(""),
});

export const updateUsageSettingsSchema = z.object({
  dailyBudgetKes: z.coerce
    .number()
    .int()
    .min(100, "The daily budget must be at least KES 100.")
    .max(10_000_000)
    .optional(),
  alertThresholdPct: z.coerce
    .number()
    .int()
    .min(10, "The alert threshold must be between 10% and 100%.")
    .max(100, "The alert threshold must be between 10% and 100%.")
    .optional(),
  studentDailyLimit: z.coerce
    .number()
    .int()
    .min(1, "Daily limits must be at least 1.")
    .max(10_000)
    .optional(),
  lecturerDailyLimit: z.coerce
    .number()
    .int()
    .min(1, "Daily limits must be at least 1.")
    .max(50_000)
    .optional(),
});

export const institutionIdParamSchema = z.object({
  id: z.string().uuid("Invalid institution ID."),
});

export const updateInstitutionSchema = z.object({
  plan: z.enum(["free", "pilot", "campus"]).optional(),
  status: z.enum(["active", "paused"]).optional(),
  seatLimit: z.coerce.number().int().min(1, "Seat limit must be at least 1.").max(100_000).optional(),
});

export const reviewedAnswerIdParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
});

export const flagReviewedAnswerSchema = z.object({
  reviewerNote: z.string().trim().min(3, "Please provide a correction note.").max(4000),
  doctrineTopic: z.string().trim().max(160).optional(),
});

export const redraftReviewedAnswerSchema = z.object({
  reviewerNote: z.string().trim().max(4000).optional(),
});

export const bulkApproveReviewedAnswersSchema = z.object({
  unitId: z.string().trim().min(1).max(64).default("all"),
  status: z.enum(["all", "draft", "needs_fix", "held"]).default("draft"),
  confirmed: z.literal(true),
  expectedCount: z.number().int().min(1).max(100000),
});
