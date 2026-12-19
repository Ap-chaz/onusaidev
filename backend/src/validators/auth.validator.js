import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().email().max(191);
export const passwordPolicySchema = z.string().min(12, "Use at least 12 characters.").max(128);
export const tokenValueSchema = z.string().trim().min(20).max(200);

export const registerSchema = z
  .object({
    email: emailSchema,
    fullName: z.string().trim().min(2).max(160),
    password: passwordPolicySchema,
    phoneNumber: z.string().trim().min(9).max(24),
    deviceHash: z.string().trim().min(8).max(128).optional(),
    institutionId: z.string().trim().min(1).max(64).optional(),
    institution: z.string().trim().min(1).max(160).optional(),
    studyLevel: z.enum(["LLB_1", "LLB_2", "LLB_3", "LLB_4", "KSL_ATP"]).optional(),
    studyYear: z.string().trim().min(1).max(30).optional(),
    language: z.enum(["EN", "SW"]).optional(),
  })
  .strict();

export const loginSchema = z
  .object({ email: emailSchema, password: z.string().min(1).max(128) })
  .strict();

export const codeSchema = z.object({ code: z.string().trim().min(6).max(20) }).strict();
export const forgotPasswordSchema = z.object({ email: emailSchema }).strict();
export const resetSchema = z.object({ token: tokenValueSchema, password: passwordPolicySchema }).strict();
export const tokenSchema = z.object({ token: tokenValueSchema }).strict();
export const verifyOtpSchema = z
  .object({
    otp: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit verification code."),
    email: emailSchema.optional(),
  })
  .strict();
export const passwordOnlySchema = z.object({ password: z.string().min(1).max(128) }).strict();
