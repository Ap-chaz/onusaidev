import { z } from "zod";

export const chatIdParamSchema = z.object({
  id: z.string().trim().min(1).max(36),
});

export const messageIdParamSchema = z.object({
  messageId: z.string().trim().min(1).max(36),
});

export const askTutorSchema = z.object({
  chatId: z.string().trim().min(1).max(36).optional(),
  unitId: z.string().trim().min(1).max(64),
  mode: z.enum(["explain_simply", "case_brief", "exam_answer", "socratic", "moot"]),
  question: z.string().trim().min(1, "Ask a question first.").max(4000),
  language: z.enum(["en", "sw"]).optional(),
});

export const flagAnswerSchema = z.object({
  messageId: z.string().trim().min(1).max(36),
  reason: z.enum(["wrong_citation", "incomplete_rule", "misstated_holding", "other"]),
  notes: z.string().trim().max(1000).default(""),
});

export const mootSessionIdParamSchema = z.object({
  id: z.string().trim().min(1).max(36),
});

export const startMootSchema = z.object({
  problemId: z.string().trim().min(1).max(64),
  side: z.enum(["appellant", "respondent"]),
});

export const submitMootRoundSchema = z.object({
  sessionId: z.string().trim().min(1).max(36),
  submission: z.string().trim().max(12_000).default(""),
});
