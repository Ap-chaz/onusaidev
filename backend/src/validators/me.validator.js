import { z } from "zod";

export const profileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(160).optional(),
    language: z.enum(["EN", "SW"]).optional(),
    lowDataMode: z.boolean().optional(),
    studyLevel: z.enum(["LLB_1", "LLB_2", "LLB_3", "LLB_4", "KSL_ATP"]).nullable().optional(),
  })
  .strict();
