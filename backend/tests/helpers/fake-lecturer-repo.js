import { randomUUID } from "node:crypto";

/**
 * In-memory Lecturer Portal repository for Vitest/Supertest tests.
 * Shares `briefEndorsements` / `pastPapers` / `flags` from `seed` when provided.
 *
 * @param {{ seed?: Record<string, any> }} state
 */
export function createFakeLecturerRepo({ briefEndorsements, seed = {}, resolveMaterial, resolveUnit } = {}) {
  const classes = new Map((seed.lecturerClasses ?? []).map((c) => [c.id, structuredClone(c)]));
  const assignments = new Map(
    (seed.lecturerAssignments ?? []).map((a) => [a.id, structuredClone(a)]),
  );
  const exams = new Map((seed.lecturerExams ?? []).map((e) => [e.id, structuredClone(e)]));
  const submissions = new Map(
    (seed.lecturerSubmissions ?? []).map((s) => [s.id, structuredClone(s)]),
  );
  const briefReviews = new Map();
  const materials = new Map();
  const announcements = new Map();
  const settings = new Map();
  const documentChunks = new Map();

  const pastPapers = seed.pastPapers ?? [];
  const flags = seed.flags ?? [];
  const briefs = seed.caseBriefs ?? [];
  const endorsements = briefEndorsements ?? new Map(Object.entries(seed.briefEndorsements ?? {}));

  function hydrateAssignment(a) {
    const cls = classes.get(a.classId);
    const total = cls?.students?.length ?? 0;
    const started = Math.min(a.started ?? 0, total);
    const completed = Math.min(a.completed ?? 0, total);
    const overdue =
      a.status === "published" && new Date(a.dueAt).getTime() < Date.now()
        ? Math.max(0, total - completed)
        : 0;
    const { started: _s, completed: _c, ...rest } = a;
    return {
      ...structuredClone(rest),
      progress: { started, completed, overdue, total },
    };
  }

  return {
    async listClasses() {
      return [...classes.values()].map((c) => structuredClone(c));
    },
    async findClassById(id) {
      const c = classes.get(id);
      return c ? structuredClone(c) : null;
    },
    async createClass(input) {
      const rec = {
        id: input.id,
        name: input.name,
        unitId: input.unitId,
        institution: input.institution,
        joinCode: input.joinCode,
        archived: false,
        createdAt: new Date().toISOString(),
        students: [],
      };
      classes.set(rec.id, rec);
      return structuredClone(rec);
    },
    async updateClass(id, patch) {
      const c = classes.get(id);
      if (!c) return null;
      if (patch.archived !== undefined) c.archived = patch.archived;
      if (patch.name !== undefined) c.name = patch.name;
      if (patch.joinCode !== undefined) c.joinCode = patch.joinCode;
      return structuredClone(c);
    },
    async setStudentStatus(classId, studentId, action) {
      const c = classes.get(classId);
      if (!c) return null;
      if (action === "remove") {
        c.students = c.students.filter((s) => s.id !== studentId);
      } else {
        c.students = c.students.map((s) =>
          s.id === studentId ? { ...s, status: action === "mute" ? "muted" : "active" } : s,
        );
      }
      return structuredClone(c);
    },
    async listAssignments() {
      return [...assignments.values()].map(hydrateAssignment);
    },
    async findAssignmentById(id) {
      const a = assignments.get(id);
      return a ? hydrateAssignment(a) : null;
    },
    async saveAssignment(input) {
      const prev = input.id ? assignments.get(input.id) : null;
      const rec = {
        id: prev?.id ?? randomUUID(),
        classId: input.classId,
        title: input.title,
        instructions: input.instructions,
        unitId: input.unitId,
        caseIds: input.caseIds,
        statutes: input.statutes,
        readingList: input.readingList,
        ...(input.pastPaperId ? { pastPaperId: input.pastPaperId } : {}),
        dueAt: input.dueAt,
        releaseAt: input.releaseAt,
        latePolicy: input.latePolicy,
        status: input.status,
        createdAt: prev?.createdAt ?? new Date().toISOString(),
        started: prev?.started ?? 0,
        completed: prev?.completed ?? 0,
        ...(prev?.nudgedAt ? { nudgedAt: prev.nudgedAt } : {}),
      };
      assignments.set(rec.id, rec);
      return hydrateAssignment(rec);
    },
    async deleteAssignment(id) {
      assignments.delete(id);
    },
    async markAssignmentNudged(id, nudgedAt) {
      const a = assignments.get(id);
      if (a) a.nudgedAt = nudgedAt.toISOString();
    },
    async listExams() {
      return [...exams.values()].map((e) => structuredClone(e));
    },
    async findExamById(id) {
      const e = exams.get(id);
      return e ? structuredClone(e) : null;
    },
    async sumPastPaperMarks(paperIds) {
      const set = new Set(paperIds);
      return pastPapers
        .filter((p) => set.has(p.id))
        .reduce((sum, p) => sum + Number(p.marks ?? 0), 0);
    },
    async saveExam(input) {
      const prev = input.id ? exams.get(input.id) : null;
      const rec = {
        id: prev?.id ?? randomUUID(),
        classId: input.classId,
        title: input.title,
        durationMins: input.durationMins,
        paperIds: input.paperIds,
        custom: input.custom,
        totalMarks: input.totalMarks,
        status: prev?.status ?? "draft",
        scores: prev?.scores ?? [],
      };
      exams.set(rec.id, rec);
      return structuredClone(rec);
    },
    async releaseExam(id, releasedAt) {
      const e = exams.get(id);
      if (!e) return null;
      e.status = "released";
      e.releasedAt = releasedAt.toISOString();
      return structuredClone(e);
    },
    async deleteExam(id) {
      exams.delete(id);
    },
    async listSubmissions() {
      return [...submissions.values()].map((s) => structuredClone(s));
    },
    async findSubmissionById(id) {
      const s = submissions.get(id);
      return s ? structuredClone(s) : null;
    },
    async markSubmission(id, input) {
      const s = submissions.get(id);
      if (!s) return null;
      s.lecturerMark = input.mark;
      s.lecturerComment = input.comment;
      s.markedAt = input.markedAt.toISOString();
      return structuredClone(s);
    },
    async listBriefReviews() {
      return [...briefReviews.values()].map((r) => structuredClone(r));
    },
    async findBriefReview(briefId) {
      const r = briefReviews.get(briefId);
      return r ? structuredClone(r) : null;
    },
    async saveBriefReview(input) {
      const rec = { briefId: input.briefId, status: input.status, history: input.history };
      briefReviews.set(input.briefId, rec);
      if (input.endorse) endorsements.set(input.briefId, input.reviewerLabel);
      else endorsements.delete(input.briefId);
      return structuredClone(rec);
    },
    async listMaterials() {
      return [...materials.values()].map((m) => structuredClone(m));
    },
    async addMaterial(input) {
      const rec = {
        id: randomUUID(),
        classId: input.classId,
        title: input.title,
        uploadedAt: input.uploadedAt.toISOString(),
        status: "uploaded",
      };
      materials.set(rec.id, rec);
      return structuredClone(rec);
    },
    async replaceDocumentChunks(documentId, { sourceFile, status, chunks }) {
      documentChunks.set(
        documentId,
        chunks.map((c, i) => ({
          id: randomUUID(),
          documentId,
          sourceFile,
          pageNumber: c.pageNumber ?? 0,
          chunkOrder: c.chunkOrder ?? i,
          content: c.content ?? "",
          status: c.status ?? status,
        })),
      );
      return this.listDocumentChunks(documentId);
    },
    async deleteDocumentChunks(documentId) {
      documentChunks.delete(documentId);
    },
    async findCourseNoteChunks({ unitCode, unitName }) {
      const notes = [...(seed.courseNotes ?? [])];
      for (const [docId, chunks] of documentChunks.entries()) {
        const mat = resolveMaterial?.(docId);
        if (!mat || mat.deletedAt || mat.status !== "PUBLISHED" || (mat.reviewStatus ?? "APPROVED") !== "APPROVED") {
          continue;
        }
        const u = resolveUnit?.(mat.unitId);
        for (const c of chunks) {
          if (c.status !== "verbatim" || !c.content) continue;
          notes.push({
            id: c.id,
            documentId: docId,
            sourceFile: c.sourceFile,
            pageNumber: c.pageNumber,
            chunkOrder: c.chunkOrder,
            content: c.content,
            materialTitle: mat.title,
            uploaderRole: mat.uploaderRole ?? "ADMIN",
            lectureDate: mat.lectureDate ?? null,
            unitCode: u?.code ?? null,
            unitName: u?.title ?? null,
          });
        }
      }
      const code = String(unitCode ?? "").toLowerCase();
      const name = String(unitName ?? "").toLowerCase();
      if (!code && !name) return structuredClone(notes);
      return structuredClone(
        notes.filter(
          (n) =>
            (code && String(n.unitCode ?? "").toLowerCase() === code) ||
            (name && String(n.unitName ?? "").toLowerCase() === name),
        ),
      );
    },
    async listDocumentChunks(documentId) {
      return structuredClone(documentChunks.get(documentId) ?? []);
    },
    async submitMaterialToAdmin(id) {
      const m = materials.get(id);
      if (!m) return null;
      m.status = "sent_to_admin";
      return structuredClone(m);
    },
    async listAnnouncements() {
      return [...announcements.values()].map((a) => structuredClone(a));
    },
    async createAnnouncement(input) {
      const rec = {
        id: randomUUID(),
        classId: input.classId,
        title: input.title,
        body: input.body,
        createdAt: input.createdAt.toISOString(),
        pinned: input.pinned,
      };
      announcements.set(rec.id, rec);
      return structuredClone(rec);
    },
    async deleteAnnouncement(id) {
      announcements.delete(id);
    },
    async getSettings(userId, defaultName) {
      return (
        settings.get(userId) ?? {
          displayName: defaultName,
          title: "Lecturer",
          notifyFlags: true,
          notifySubmissions: true,
          notifyWeeklyDigest: false,
          defaultShareStudentData: false,
        }
      );
    },
    async saveSettings(userId, input) {
      const next = structuredClone(input);
      settings.set(userId, next);
      return structuredClone(next);
    },
    async countOpenFlags() {
      return flags.filter((f) => f.status === "open").length;
    },
    async countTotalBriefs() {
      return briefs.length;
    },
  };
}
