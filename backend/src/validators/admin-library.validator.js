import { z } from "zod";

import { materialCategoryEnum } from "./library.validator.js";

const slug = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lower-case letters, numbers and dashes.");

const id = z.string().trim().min(1).max(64);
const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd format.");

export const institutionSchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    slug,
    country: z.string().trim().min(2).max(60).optional(),
  })
  .strict();

export const programmeSchema = z
  .object({
    institutionId: id,
    name: z.string().trim().min(2).max(160),
    slug,
    awardLevel: z.string().trim().min(2).max(40).optional(),
  })
  .strict();

export const yearSchema = z
  .object({
    programmeId: id,
    yearNumber: z.coerce.number().int().min(1).max(8),
  })
  .strict();

export const semesterSchema = z
  .object({
    yearId: id,
    semesterNumber: z.coerce.number().int().min(1).max(4),
  })
  .strict();

export const unitSchema = z
  .object({
    semesterId: id,
    code: z.string().trim().min(2).max(40),
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(500).optional(),
  })
  .strict();

export const adminMaterialsQuery = z
  .object({
    q: z.string().trim().max(160).optional(),
    programmeId: id.optional(),
    yearId: id.optional(),
    semesterId: id.optional(),
    unitId: id.optional(),
    category: materialCategoryEnum.optional(),
    access: z.enum(["free", "premium"]).optional(),
    status: z.enum(["draft", "published", "unpublished", "archived"]).optional(),
    reviewStatus: z.enum(["pending", "approved", "rejected"]).optional(),
    uploaderRole: z.enum(["student", "lecturer", "admin"]).optional(),
    includeDrafts: z.enum(["true", "false"]).optional(),
    sort: z.enum(["recent", "popular", "title", "oldest"]).default("recent"),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export const createMaterialSchema = z
  .object({
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().min(2).max(600),
    unitId: id,
    programmeId: id.optional(),
    yearId: id.optional(),
    semesterId: id.optional(),
    category: materialCategoryEnum,
    access: z.enum(["free", "premium"]).default("free"),
    status: z.enum(["draft", "published"]).default("draft"),
    lectureDate: isoDate.optional().or(z.literal("")),
    shareAcrossSchools: z.union([z.boolean(), z.enum(["true", "false"])]).optional(),
    corpus: z.boolean().optional(),
  })
  .strict();

export const updateMaterialSchema = z
  .object({
    title: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().min(2).max(600).optional(),
    unitId: id.optional(),
    programmeId: id.optional(),
    yearId: id.optional(),
    semesterId: id.optional(),
    category: materialCategoryEnum.optional(),
    access: z.enum(["free", "premium"]).optional(),
    lectureDate: isoDate.optional().or(z.literal("")),
    shareAcrossSchools: z.union([z.boolean(), z.enum(["true", "false"])]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field.");

export const materialIdParam = z.object({ id }).strict();

export const rejectMaterialSchema = z
  .object({
    reason: z.string().trim().min(3, "Provide a rejection reason (at least 3 characters).").max(500),
  })
  .strict();

export const paginationQuery = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    materialId: id.optional(),
  })
  .strict();

export const grantEntitlementSchema = z
  .object({
    userId: id,
    scope: z.enum(["ALL_PREMIUM", "PROGRAMME", "MATERIAL"]).default("ALL_PREMIUM"),
    targetId: id.optional(),
    source: z.enum(["SUBSCRIPTION", "PURCHASE", "ADMIN_GRANT"]).default("ADMIN_GRANT"),
    expiresAt: z.string().datetime().optional(),
    note: z.string().trim().max(255).optional(),
  })
  .strict();
