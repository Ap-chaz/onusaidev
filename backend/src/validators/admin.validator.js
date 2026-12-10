import { z } from "zod";

export const listUsersQuery = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    role: z.enum(["STUDENT", "LECTURER", "ADMIN"]).optional(),
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED"]).optional(),
    q: z.string().trim().min(1).max(191).optional(),
  })
  .strict();

export const userIdParamSchema = z.object({ id: z.string().min(1).max(64) }).strict();

export const updateUserSchema = z
  .object({
    role: z.enum(["STUDENT", "LECTURER", "ADMIN"]).optional(),
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED"]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field.");

export const auditQuery = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    action: z.string().trim().min(1).max(80).optional(),
  })
  .strict();
