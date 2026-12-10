import { z } from "zod";

export const classIdParamSchema = z.object({ id: z.string().trim().min(1).max(36) });
export const idParamSchema = z.object({ id: z.string().trim().min(1).max(64) });
export const briefIdParamSchema = z.object({ briefId: z.string().trim().min(1).max(64) });

export const classStudentParamSchema = z.object({
  id: z.string().trim().min(1).max(36),
  studentId: z.string().trim().min(1).max(64),
});

export const createClassSchema = z.object({
  name: z.string().trim().min(1, "Give the class a name.").max(160),
  unitId: z.string().trim().min(1).max(64),
});

export const updateClassSchema = z.object({
  archived: z.boolean().optional(),
  rotateCode: z.boolean().optional(),
  name: z.string().trim().min(1).max(160).optional(),
});

export const setStudentSchema = z.object({
  action: z.enum(["mute", "unmute", "remove"]),
});

export const saveAssignmentSchema = z.object({
  id: z.string().trim().min(1).max(36).optional(),
  classId: z.string().trim().min(1).max(36),
  title: z.string().trim().min(1, "Add a title for the assignment.").max(200),
  instructions: z.string().trim().max(5000).default(""),
  unitId: z.string().trim().min(1).max(64),
  caseIds: z.array(z.string().trim().max(64)).max(30).default([]),
  statutes: z.array(z.string().trim().max(200)).max(30).default([]),
  readingList: z.array(z.string().trim().max(240)).max(30).default([]),
  pastPaperId: z.string().trim().max(64).optional(),
  dueAt: z.string().trim().min(1, "Choose a due date and time."),
  releaseAt: z.string().trim().min(1),
  latePolicy: z.enum(["closed", "penalty10", "open"]).default("closed"),
  status: z.enum(["draft", "published"]).default("draft"),
});

export const saveExamSchema = z.object({
  id: z.string().trim().min(1).max(36).optional(),
  classId: z.string().trim().min(1).max(36),
  title: z.string().trim().min(1, "Name the exam.").max(200),
  durationMins: z.coerce
    .number()
    .int()
    .min(10, "Duration must be between 10 and 300 minutes.")
    .max(300, "Duration must be between 10 and 300 minutes."),
  paperIds: z.array(z.string().trim().max(64)).max(30).default([]),
  custom: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(64),
        text: z.string().trim().max(2000),
        marks: z.coerce.number().int().min(1).max(200),
      }),
    )
    .max(30)
    .default([]),
});

export const markSubmissionSchema = z.object({
  mark: z.coerce.number().min(0),
  comment: z.string().trim().max(4000).default(""),
});

export const exportMarksQuerySchema = z.object({
  classId: z.string().trim().min(1).max(36).default("all"),
});

export const insightsQuerySchema = z.object({
  classId: z.string().trim().min(1).max(36).default("all"),
  days: z.coerce.number().int().min(1).max(365).default(30),
});

export const reviewBriefSchema = z.object({
  status: z.enum(["approved", "changes_requested", "rejected"]),
  note: z.string().trim().max(2000).default(""),
});

export const addMaterialSchema = z.object({
  classId: z.string().trim().min(1).max(36),
  title: z.string().trim().min(1, "Name the material.").max(240),
});

export const createAnnouncementSchema = z.object({
  classId: z.string().trim().min(1).max(36),
  title: z.string().trim().min(1, "Add a title and a message.").max(200),
  body: z.string().trim().min(1, "Add a title and a message.").max(4000),
  pinned: z.boolean().default(false),
});

export const saveLecturerSettingsSchema = z.object({
  displayName: z.string().trim().min(1, "Display name can't be empty.").max(160),
  title: z.string().trim().max(80).default("Lecturer"),
  notifyFlags: z.boolean().default(true),
  notifySubmissions: z.boolean().default(true),
  notifyWeeklyDigest: z.boolean().default(false),
  defaultShareStudentData: z.boolean().default(false),
});
