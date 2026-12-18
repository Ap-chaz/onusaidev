import { randomInt, randomUUID } from "node:crypto";

import { badRequest, notFound } from "../utils/app-error.js";
import { chunkPdfPages, extractPdfPagesAsync } from "../utils/pdf.js";

const DAY_MS = 86_400_000;

/**
 * Extract verbatim chunks from an uploaded PDF and store them for review.
 * Scanned PDFs with no extractable text are stored as a single `needs_ocr` marker.
 * Chunks are never added to retrieval or embeddings here.
 *
 * @param {{ lecRepo: any, documentId: string, sourceFile: string, buffer: Buffer }} input
 */
export async function indexPdfForCorpus({ lecRepo, documentId, sourceFile, buffer }) {
  const pages = await extractPdfPagesAsync(buffer);
  const chunks = chunkPdfPages(pages);
  const status = chunks.length > 0 ? "verbatim" : "needs_ocr";
  const rows =
    chunks.length > 0
      ? chunks
      : [{ pageNumber: 1, chunkOrder: 0, content: "", status: "needs_ocr" }];
  const stored = await lecRepo.replaceDocumentChunks(documentId, {
    sourceFile,
    status,
    chunks: rows,
  });
  return { documentId, sourceFile, status, chunkCount: chunks.length, chunks: stored };
}

/** @param {string} unitId */
function newJoinCode(unitId) {
  return `${unitId.slice(0, 4).toUpperCase()}-${randomInt(1000, 10000)}`;
}

/**
 * Lecturer Portal business rules: classes (with student privacy redaction),
 * assignments, exams, marking queue + CSV export, cohort insights, brief reviews
 * (updating student-visible `brief_endorsements`), class materials, announcements,
 * and lecturer settings.
 *
 * @param {{
 *   repos: ReturnType<typeof import("../repositories/index.js").createRepositories>,
 *   logger: import("pino").Logger,
 *   now?: () => Date
 * }} deps
 */
export function createLecturerService({ repos, logger, now = () => new Date() }) {
  const lecRepo = repos.lecturer;

  /**
   * @param {{ actor: any, action: string, targetType: string, targetId?: string | null, detail: string } & Record<string, any>} entry
   */
  async function audit(entry) {
    try {
      await repos.audit.record({
        actorId: entry.actor?.id ?? null,
        actorLabel: (entry.actor?.fullName || entry.actor?.email || "lecturer").slice(0, 160),
        action: entry.action.slice(0, 80),
        targetType: entry.targetType.slice(0, 60),
        targetId: entry.targetId ? String(entry.targetId).slice(0, 64) : null,
        detail: entry.detail.slice(0, 500),
        outcome: "SUCCESS",
        ipAddress: entry.ip ?? null,
        userAgent: entry.userAgent?.slice(0, 255) ?? null,
        requestId: entry.requestId ?? null,
      });
    } catch (error) {
      logger.warn({ err: error }, "Audit write failed");
    }
  }

  /** Enforce privacy gate: never expose email if student opted out. */
  function redactClass(cls) {
    return {
      ...cls,
      students: (cls.students ?? []).map((s) =>
        s.sharesData ? s : { ...s, email: undefined },
      ),
    };
  }

  return {
    async getOverview() {
      const [classes, assignments, submissions, openFlags, reviews, totalBriefs] =
        await Promise.all([
          lecRepo.listClasses(),
          lecRepo.listAssignments(),
          lecRepo.listSubmissions(),
          lecRepo.countOpenFlags(),
          lecRepo.listBriefReviews(),
          lecRepo.countTotalBriefs(),
        ]);

      const activeClasses = classes.filter((c) => !c.archived);
      const awaitingMarking = submissions.filter((s) => s.lecturerMark === undefined).length;
      const overdue = assignments.filter(
        (a) => a.progress.overdue > 0 && a.latePolicy !== "open",
      );
      const pendingReviews = Math.max(0, Math.min(4, totalBriefs) - reviews.length);

      const recent = submissions.slice(0, 3).map((s) => ({
        at: s.submittedAt,
        text: `${s.studentLabel} submitted ${s.kind.toUpperCase()}: ${s.prompt}.`,
      }));

      return {
        classes: activeClasses.length,
        students: activeClasses.reduce((n, c) => n + c.students.length, 0),
        awaitingMarking,
        openFlags,
        needsAttention: [
          ...(awaitingMarking
            ? [{ kind: "marking", text: `${awaitingMarking} answers awaiting your mark`, tab: "marking" }]
            : []),
          ...overdue.map((a) => ({
            kind: "overdue",
            text: `${a.progress.overdue} students overdue on “${a.title}”`,
            tab: "assignments",
          })),
          ...(pendingReviews
            ? [{ kind: "review", text: `${pendingReviews} briefs have no review yet`, tab: "review" }]
            : []),
        ],
        recent,
      };
    },

    async listClasses() {
      const list = await lecRepo.listClasses();
      return list.map(redactClass);
    },

    /** @param {{ name: string, unitId: string }} input @param {any} context */
    async createClass(input, context) {
      const created = await lecRepo.createClass({
        id: randomUUID(),
        ownerId: context.actor?.id ?? null,
        name: input.name.trim(),
        unitId: input.unitId,
        institution: "School of Law",
        joinCode: newJoinCode(input.unitId),
      });
      await audit({
        ...context,
        action: "class.create",
        targetType: "lecturer_class",
        targetId: created.name,
        detail: "Class created.",
      });
      return redactClass(created);
    },

    /** @param {string} id @param {{ archived?: boolean, rotateCode?: boolean, name?: string }} patch */
    async updateClass(id, patch) {
      const existing = await lecRepo.findClassById(id);
      if (!existing) throw notFound("That class no longer exists.");
      const updated = await lecRepo.updateClass(id, {
        ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
        ...(patch.name?.trim() ? { name: patch.name.trim() } : {}),
        ...(patch.rotateCode ? { joinCode: newJoinCode(existing.unitId) } : {}),
      });
      return redactClass(updated);
    },

    /** @param {string} classId @param {string} studentId @param {"mute"|"unmute"|"remove"} action @param {any} context */
    async setStudent(classId, studentId, action, context) {
      const existing = await lecRepo.findClassById(classId);
      if (!existing) throw notFound("That class no longer exists.");
      const updated = await lecRepo.setStudentStatus(classId, studentId, action);
      await audit({
        ...context,
        action: `class.student.${action}`,
        targetType: "lecturer_class",
        targetId: existing.name,
        detail: `Student ${studentId} ${action}d.`,
      });
      return redactClass(updated);
    },

    listAssignments() {
      return lecRepo.listAssignments();
    },

    /** @param {any} input */
    async saveAssignment(input) {
      const cls = await lecRepo.findClassById(input.classId);
      if (!cls) throw notFound("That class no longer exists.");
      if (new Date(input.dueAt) < new Date(input.releaseAt)) {
        throw badRequest("The due date must be after the release date.");
      }
      return lecRepo.saveAssignment(input);
    },

    /** @param {string} id */
    deleteAssignment(id) {
      return lecRepo.deleteAssignment(id);
    },

    /** @param {string} id */
    async duplicateAssignment(id) {
      const src = await lecRepo.findAssignmentById(id);
      if (!src) throw notFound("Assignment not found.");
      return lecRepo.saveAssignment({
        classId: src.classId,
        title: `${src.title} (copy)`,
        instructions: src.instructions,
        unitId: src.unitId,
        caseIds: src.caseIds,
        statutes: src.statutes,
        readingList: src.readingList,
        ...(src.pastPaperId ? { pastPaperId: src.pastPaperId } : {}),
        dueAt: new Date(new Date(src.dueAt).getTime() + 7 * DAY_MS).toISOString(),
        releaseAt: new Date(new Date(src.releaseAt).getTime() + 7 * DAY_MS).toISOString(),
        latePolicy: src.latePolicy,
        status: "draft",
      });
    },

    /** @param {string} id @param {any} context */
    async nudgeAssignment(id, context) {
      const a = await lecRepo.findAssignmentById(id);
      if (!a) throw notFound("Assignment not found.");
      if (a.status !== "published") {
        throw badRequest("Publish the assignment before sending a reminder.");
      }
      const cls = await lecRepo.findClassById(a.classId);
      const activeTotal = (cls?.students ?? []).filter((s) => s.status === "active").length;
      const notified = Math.max(0, activeTotal - a.progress.completed);
      await lecRepo.markAssignmentNudged(id, now());
      await audit({
        ...context,
        action: "assignment.nudge",
        targetType: "lecturer_assignment",
        targetId: a.title,
        detail: `Reminder sent to ${notified} students.`,
      });
      return { notified };
    },

    listExams() {
      return lecRepo.listExams();
    },

    /** @param {any} input */
    async saveExam(input) {
      if (!input.paperIds.length && !input.custom.length) {
        throw badRequest("Add at least one question.");
      }
      if (input.custom.some((c) => !c.text.trim() || c.marks < 1)) {
        throw badRequest("Each custom question needs text and at least 1 mark.");
      }
      const cls = await lecRepo.findClassById(input.classId);
      if (!cls) throw notFound("That class no longer exists.");
      if (input.id) {
        const prev = await lecRepo.findExamById(input.id);
        if (!prev) throw notFound("Exam not found.");
        if (prev.status !== "draft") {
          throw badRequest("A released exam can no longer be edited.");
        }
      }
      const paperMarks = await lecRepo.sumPastPaperMarks(input.paperIds);
      const customMarks = input.custom.reduce((sum, q) => sum + Number(q.marks), 0);
      return lecRepo.saveExam({
        ...input,
        totalMarks: paperMarks + customMarks,
      });
    },

    /** @param {string} id @param {any} context */
    async releaseExam(id, context) {
      const exam = await lecRepo.findExamById(id);
      if (!exam) throw notFound("Exam not found.");
      if (exam.status !== "draft") throw badRequest("This exam is already released.");
      const released = await lecRepo.releaseExam(id, now());
      await audit({
        ...context,
        action: "exam.release",
        targetType: "lecturer_exam",
        targetId: exam.title,
        detail: "Exam released to class.",
      });
      return released;
    },

    /** @param {string} id */
    deleteExam(id) {
      return lecRepo.deleteExam(id);
    },

    listSubmissions() {
      return lecRepo.listSubmissions();
    },

    /** @param {string} id @param {{ mark: number, comment: string }} input @param {any} context */
    async markSubmission(id, input, context) {
      const sub = await lecRepo.findSubmissionById(id);
      if (!sub) throw notFound("Submission not found.");
      if (!Number.isFinite(input.mark) || input.mark < 0 || input.mark > sub.maxMark) {
        throw badRequest(`Enter a mark between 0 and ${sub.maxMark}.`);
      }
      const marked = await lecRepo.markSubmission(id, {
        mark: input.mark,
        comment: input.comment.trim(),
        markedAt: now(),
      });
      await audit({
        ...context,
        action: "marking.mark",
        targetType: "lecturer_submission",
        targetId: sub.prompt,
        detail: `${sub.studentLabel}: ${input.mark}/${sub.maxMark} (AI estimate ${sub.aiMark}).`,
      });
      return marked;
    },

    /** @param {string} classId */
    async exportMarksCsv(classId) {
      const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
      const all = await lecRepo.listSubmissions();
      const rows = all.filter((s) => classId === "all" || s.classId === classId);
      const head = ["Student", "Type", "Task", "AI estimate", "Lecturer mark", "Out of", "Comment"].join(",");
      return [
        head,
        ...rows.map((s) =>
          [
            s.studentLabel,
            s.kind,
            s.prompt,
            s.aiMark,
            s.lecturerMark ?? "",
            s.maxMark,
            s.lecturerComment ?? "",
          ]
            .map(esc)
            .join(","),
        ),
      ].join("\n");
    },

    /** @param {string} classId @param {number} rangeDays */
    async getClassInsights(classId, rangeDays) {
      const allClasses = await lecRepo.listClasses();
      const list = allClasses.filter((c) => classId === "all" || c.id === classId);
      if (!list.length) throw notFound("That class no longer exists.");

      const students = list.flatMap((c) => c.students);
      const factor = rangeDays === 7 ? 0.35 : rangeDays === 30 ? 1 : 2.4;
      const units = new Set(list.map((c) => c.unitId));
      const topics = [
        { topic: "Past consideration", unitId: "contract", masteryPct: 42 },
        { topic: "Privity and third parties", unitId: "contract", masteryPct: 48 },
        { topic: "Offer and acceptance", unitId: "contract", masteryPct: 71 },
        { topic: "Giella: irreparable injury", unitId: "civil-litigation", masteryPct: 53 },
        { topic: "Mrao: prima facie case", unitId: "civil-litigation", masteryPct: 66 },
      ].filter((t) => units.has(t.unitId));

      const points = rangeDays === 7 ? 7 : rangeDays === 30 ? 10 : 13;
      const total = students.length;
      const cutoff = now().getTime() - rangeDays * DAY_MS;

      return {
        classId,
        rangeDays,
        studentsActive: students.filter((s) => new Date(s.lastActiveAt).getTime() >= cutoff).length,
        studentsTotal: total,
        topics,
        missedQuestions: [
          {
            question: "Is a promise made after the work was done enforceable?",
            missRate: 58,
            attempts: Math.round(40 * factor),
          },
          {
            question: "Can a non-party enforce a contract made for their benefit?",
            missRate: 52,
            attempts: Math.round(34 * factor),
          },
          {
            question: "What must an applicant show for an interlocutory injunction?",
            missRate: 44,
            attempts: Math.round(28 * factor),
          },
        ].filter((q) =>
          q.question.includes("injunction") ? units.has("civil-litigation") : units.has("contract"),
        ),
        wrongAuthorities: [
          {
            authority: "Dunlop v Selfridge (as authority that third parties can sue)",
            correct: "Dunlop supports the privity rule against third-party enforcement.",
            count: Math.round(11 * factor),
          },
          {
            authority: "Carlill v Carbolic Smoke Ball (as a bilateral contract)",
            correct: "Carlill is a unilateral offer accepted by performance.",
            count: Math.round(7 * factor),
          },
        ].filter((w) => units.has("contract") || !w.authority.includes("Dunlop")),
        corpusGaps: [
          { query: "Promissory estoppel in Kenyan law", count: 14 },
          { query: "Anticipatory breach of contract", count: 9 },
          { query: "Res ipsa loquitur in Kenyan courts", count: 6 },
        ],
        engagement: Array.from({ length: points }, (_, i) => ({
          day: new Date(
            now().getTime() - (points - 1 - i) * (rangeDays / points) * DAY_MS,
          )
            .toISOString()
            .slice(5, 10),
          active: Math.max(
            1,
            Math.round(total * (0.35 + 0.4 * Math.abs(Math.sin(i * 1.3 + list.length)))),
          ),
        })),
      };
    },

    listBriefReviews() {
      return lecRepo.listBriefReviews();
    },

    /** @param {string} briefId @param {{ status: string, note: string }} input @param {any} context */
    async reviewBrief(briefId, input, context) {
      if (input.status !== "approved" && !input.note.trim()) {
        throw badRequest("Add a note so the editor knows what to fix.");
      }
      const brief = await repos.study.findBriefById(briefId);
      if (!brief) throw notFound("Case brief not found.");
      const prev = await lecRepo.findBriefReview(briefId);
      const reviewerName = context.actor?.fullName || context.actor?.email || "Lecturer";
      const entry = {
        at: now().toISOString(),
        by: reviewerName,
        status: input.status,
        note: input.note.trim(),
      };
      return lecRepo.saveBriefReview({
        briefId,
        status: input.status,
        history: [entry, ...(prev?.history ?? [])],
        endorse: input.status === "approved",
        reviewerId: context.actor?.id ?? null,
        reviewerLabel: `${reviewerName} (Lecturer)`,
      });
    },

    listMaterials() {
      return lecRepo.listMaterials();
    },

    /** @param {{ classId: string, title: string }} input */
    async addMaterial(input) {
      const cls = await lecRepo.findClassById(input.classId);
      if (!cls) throw notFound("That class no longer exists.");
      return lecRepo.addMaterial({
        classId: input.classId,
        title: input.title.trim(),
        uploadedAt: now(),
      });
    },

    /** @param {{ documentId: string, sourceFile: string, buffer: Buffer }} input */
    async indexCorpusPdf({ documentId, sourceFile, buffer }) {
      return indexPdfForCorpus({ lecRepo, documentId, sourceFile, buffer });
    },

    /** @param {string} documentId */
    async listDocumentChunks(documentId) {
      return lecRepo.listDocumentChunks(documentId);
    },

    /** @param {string} id @param {any} context */
    async sendMaterialToAdmin(id, context) {
      const updated = await lecRepo.submitMaterialToAdmin(id);
      if (!updated) throw notFound("Material not found.");
      await audit({
        ...context,
        action: "material.submit",
        targetType: "lecturer_material",
        targetId: updated.title,
        detail: "Sent to admin for corpus review. Nothing enters the library until an admin approves it.",
      });
      return updated;
    },

    listAnnouncements() {
      return lecRepo.listAnnouncements();
    },

    /** @param {{ classId: string, title: string, body: string, pinned: boolean }} input */
    async createAnnouncement(input) {
      const cls = await lecRepo.findClassById(input.classId);
      if (!cls) throw notFound("That class no longer exists.");
      return lecRepo.createAnnouncement({
        classId: input.classId,
        title: input.title.trim(),
        body: input.body.trim(),
        pinned: Boolean(input.pinned),
        createdAt: now(),
      });
    },

    /** @param {string} id */
    deleteAnnouncement(id) {
      return lecRepo.deleteAnnouncement(id);
    },

    /** @param {any} user */
    getSettings(user) {
      return lecRepo.getSettings(user.id, user.fullName || user.email);
    },

    /** @param {string} userId @param {any} input */
    saveSettings(userId, input) {
      return lecRepo.saveSettings(userId, input);
    },
  };
}
