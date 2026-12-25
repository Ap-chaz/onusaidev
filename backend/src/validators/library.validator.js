import { z } from "zod";

export const libraryIdParam = z.object({ id: z.string().trim().min(1).max(64) }).strict();
export const savedMaterialParam = z
  .object({ materialId: z.string().trim().min(1).max(64) })
  .strict();
export const signedTokenParam = z
  .object({
    token: z.string().trim().min(10).max(1024),
    filename: z.string().trim().min(1).max(255).optional(),
  })
  .strict();

export const parentQuery = (key) =>
  z.object({ [key]: z.string().trim().min(1).max(64).optional() }).strict();

export const materialCategoryEnum = z.enum([
  "complete_unit_notes",
  "daily_lecture_notes",
  "supplementary_reading",
  "past_exams",
  "revision_materials",
  "case_studies",
  "other",
]);

export const listMaterialsQuery = z
  .object({
    q: z.string().trim().max(160).optional(),
    institutionId: z.string().trim().min(1).max(64).optional(),
    programmeId: z.string().trim().min(1).max(64).optional(),
    yearId: z.string().trim().min(1).max(64).optional(),
    semesterId: z.string().trim().min(1).max(64).optional(),
    unitId: z.string().trim().min(1).max(64).optional(),
    category: materialCategoryEnum.optional(),
    access: z.enum(["free", "premium"]).optional(),
    sort: z.enum(["recent", "popular", "title", "oldest"]).default("recent"),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export const studentCreateMaterialSchema = z
  .object({
    unitId: z.string().trim().min(1).max(64),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().min(2).max(600),
    category: materialCategoryEnum.default("daily_lecture_notes"),
    lectureDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format for lecture date.")
      .optional()
      .or(z.literal("")),
  })
  .strict();
