import { randomUUID } from "node:crypto";

/** @template T @param {unknown} value @param {T} fallback @returns {T} */
function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return /** @type {T} */ (value);
}

/** @param {Date | string} v */
function toIso(v) {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

/** @param {any} s */
function mapStudentRow(s) {
  const shares = Boolean(s.shares_data);
  const dto = {
    id: s.id,
    label: s.label,
    sharesData: shares,
    status: s.status === "muted" ? "muted" : "active",
    masteryPct: Number(s.mastery_pct ?? 50),
    lastActiveAt: toIso(s.last_active_at),
  };
  if (shares && s.email) dto.email = s.email;
  return dto;
}

/** @param {any} a @param {number} classTotal */
function mapAssignmentRow(a, classTotal) {
  const started = Math.min(Number(a.started_count ?? 0), classTotal);
  const completed = Math.min(Number(a.completed_count ?? 0), classTotal);
  const dueMs = new Date(a.due_at).getTime();
  const overdue = a.status === "published" && dueMs < Date.now() ? Math.max(0, classTotal - completed) : 0;
  const dto = {
    id: a.id,
    classId: a.class_id,
    title: a.title,
    instructions: a.instructions ?? "",
    unitId: a.unit_id,
    caseIds: parseJson(a.case_ids_json, []),
    statutes: parseJson(a.statutes_json, []),
    readingList: parseJson(a.reading_list_json, []),
    dueAt: toIso(a.due_at),
    releaseAt: toIso(a.release_at),
    latePolicy: a.late_policy,
    status: a.status,
    createdAt: toIso(a.created_at),
    progress: { started, completed, overdue, total: classTotal },
  };
  if (a.past_paper_id) dto.pastPaperId = a.past_paper_id;
  if (a.nudged_at) dto.nudgedAt = toIso(a.nudged_at);
  return dto;
}

/** @param {any} e */
function mapExamRow(e) {
  const dto = {
    id: e.id,
    classId: e.class_id,
    title: e.title,
    durationMins: Number(e.duration_mins),
    paperIds: parseJson(e.paper_ids_json, []),
    custom: parseJson(e.custom_questions_json, []),
    totalMarks: Number(e.total_marks),
    status: e.status,
    scores: parseJson(e.scores_json, []),
  };
  if (e.released_at) dto.releasedAt = toIso(e.released_at);
  return dto;
}

/** @param {any} s */
function mapSubmissionRow(s) {
  const dto = {
    id: s.id,
    classId: s.class_id,
    studentLabel: s.student_label,
    kind: s.kind,
    prompt: s.prompt,
    answer: s.answer_text,
    aiMark: Number(s.ai_mark),
    maxMark: Number(s.max_mark),
    aiComment: s.ai_comment,
    submittedAt: toIso(s.submitted_at),
  };
  if (s.lecturer_mark !== null && s.lecturer_mark !== undefined) {
    dto.lecturerMark = Number(s.lecturer_mark);
  }
  if (s.lecturer_comment !== null && s.lecturer_comment !== undefined) {
    dto.lecturerComment = s.lecturer_comment;
  }
  if (s.marked_at) dto.markedAt = toIso(s.marked_at);
  return dto;
}

/**
 * MySQL 8.4 repository for Phase 5C Lecturer Portal.
 *
 * @param {import("mysql2/promise").Pool} pool
 */
export function createLecturerRepository(pool) {
  return {
    async listClasses() {
      const [[classRows], [studentRows]] = await Promise.all([
        pool.execute(`SELECT * FROM lecturer_classes ORDER BY created_at DESC`),
        pool.execute(`SELECT * FROM lecturer_class_students ORDER BY id ASC`),
      ]);
      const byClass = new Map();
      for (const s of studentRows) {
        const list = byClass.get(s.class_id) ?? [];
        list.push(mapStudentRow(s));
        byClass.set(s.class_id, list);
      }
      return classRows.map((c) => ({
        id: c.id,
        name: c.name,
        unitId: c.unit_id,
        institution: c.institution,
        joinCode: c.join_code,
        archived: Boolean(c.archived),
        createdAt: toIso(c.created_at),
        students: byClass.get(c.id) ?? [],
      }));
    },

    /** @param {string} id */
    async findClassById(id) {
      const [[rows], [studentRows]] = await Promise.all([
        pool.execute(`SELECT * FROM lecturer_classes WHERE id = ? LIMIT 1`, [id]),
        pool.execute(`SELECT * FROM lecturer_class_students WHERE class_id = ? ORDER BY id ASC`, [id]),
      ]);
      const c = rows[0];
      if (!c) return null;
      return {
        id: c.id,
        name: c.name,
        unitId: c.unit_id,
        institution: c.institution,
        joinCode: c.join_code,
        archived: Boolean(c.archived),
        createdAt: toIso(c.created_at),
        students: studentRows.map(mapStudentRow),
      };
    },

    /** @param {{ id: string, ownerId: string | null, name: string, unitId: string, institution: string, joinCode: string }} input */
    async createClass(input) {
      await pool.execute(
        `INSERT INTO lecturer_classes (id, owner_id, name, unit_id, institution, join_code, archived)
         VALUES (?, ?, ?, ?, ?, ?, 0)`,
        [input.id, input.ownerId, input.name, input.unitId, input.institution, input.joinCode],
      );
      return this.findClassById(input.id);
    },

    /** @param {string} id @param {{ archived?: boolean, name?: string, joinCode?: string }} patch */
    async updateClass(id, patch) {
      const sets = [];
      const values = [];
      if (patch.archived !== undefined) {
        sets.push("archived = ?");
        values.push(patch.archived ? 1 : 0);
      }
      if (patch.name !== undefined) {
        sets.push("name = ?");
        values.push(patch.name);
      }
      if (patch.joinCode !== undefined) {
        sets.push("join_code = ?");
        values.push(patch.joinCode);
      }
      if (sets.length) {
        await pool.execute(`UPDATE lecturer_classes SET ${sets.join(", ")} WHERE id = ?`, [
          ...values,
          id,
        ]);
      }
      return this.findClassById(id);
    },

    /** @param {string} classId @param {string} studentId @param {"mute"|"unmute"|"remove"} action */
    async setStudentStatus(classId, studentId, action) {
      if (action === "remove") {
        await pool.execute(
          `DELETE FROM lecturer_class_students WHERE id = ? AND class_id = ?`,
          [studentId, classId],
        );
      } else {
        await pool.execute(
          `UPDATE lecturer_class_students SET status = ? WHERE id = ? AND class_id = ?`,
          [action === "mute" ? "muted" : "active", studentId, classId],
        );
      }
      return this.findClassById(classId);
    },

    async listAssignments() {
      const [[rows], [counts]] = await Promise.all([
        pool.execute(`SELECT * FROM lecturer_assignments ORDER BY created_at DESC`),
        pool.execute(
          `SELECT class_id, COUNT(*) AS cnt FROM lecturer_class_students GROUP BY class_id`,
        ),
      ]);
      const countMap = new Map(counts.map((r) => [r.class_id, Number(r.cnt)]));
      return rows.map((a) => mapAssignmentRow(a, countMap.get(a.class_id) ?? 0));
    },

    /** @param {string} id */
    async findAssignmentById(id) {
      const [rows] = await pool.execute(`SELECT * FROM lecturer_assignments WHERE id = ? LIMIT 1`, [
        id,
      ]);
      const a = rows[0];
      if (!a) return null;
      const [cntRows] = await pool.execute(
        `SELECT COUNT(*) AS cnt FROM lecturer_class_students WHERE class_id = ?`,
        [a.class_id],
      );
      return mapAssignmentRow(a, Number(cntRows[0]?.cnt ?? 0));
    },

    /** @param {any} input */
    async saveAssignment(input) {
      if (input.id) {
        await pool.execute(
          `UPDATE lecturer_assignments
           SET class_id = ?, title = ?, instructions = ?, unit_id = ?, case_ids_json = ?,
               statutes_json = ?, reading_list_json = ?, past_paper_id = ?, due_at = ?,
               release_at = ?, late_policy = ?, status = ?
           WHERE id = ?`,
          [
            input.classId,
            input.title,
            input.instructions,
            input.unitId,
            JSON.stringify(input.caseIds),
            JSON.stringify(input.statutes),
            JSON.stringify(input.readingList),
            input.pastPaperId ?? null,
            new Date(input.dueAt),
            new Date(input.releaseAt),
            input.latePolicy,
            input.status,
            input.id,
          ],
        );
        return this.findAssignmentById(input.id);
      }
      const id = randomUUID();
      await pool.execute(
        `INSERT INTO lecturer_assignments
          (id, class_id, title, instructions, unit_id, case_ids_json, statutes_json, reading_list_json, past_paper_id, due_at, release_at, late_policy, status, started_count, completed_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`,
        [
          id,
          input.classId,
          input.title,
          input.instructions,
          input.unitId,
          JSON.stringify(input.caseIds),
          JSON.stringify(input.statutes),
          JSON.stringify(input.readingList),
          input.pastPaperId ?? null,
          new Date(input.dueAt),
          new Date(input.releaseAt),
          input.latePolicy,
          input.status,
        ],
      );
      return this.findAssignmentById(id);
    },

    /** @param {string} id */
    async deleteAssignment(id) {
      await pool.execute(`DELETE FROM lecturer_assignments WHERE id = ?`, [id]);
    },

    /** @param {string} id @param {Date} nudgedAt */
    async markAssignmentNudged(id, nudgedAt) {
      await pool.execute(`UPDATE lecturer_assignments SET nudged_at = ? WHERE id = ?`, [
        nudgedAt,
        id,
      ]);
    },

    async listExams() {
      const [rows] = await pool.execute(`SELECT * FROM lecturer_exams ORDER BY created_at DESC`);
      return rows.map(mapExamRow);
    },

    /** @param {string} id */
    async findExamById(id) {
      const [rows] = await pool.execute(`SELECT * FROM lecturer_exams WHERE id = ? LIMIT 1`, [id]);
      return rows[0] ? mapExamRow(rows[0]) : null;
    },

    /** @param {string[]} paperIds */
    async sumPastPaperMarks(paperIds) {
      if (!paperIds.length) return 0;
      const placeholders = paperIds.map(() => "?").join(", ");
      const [rows] = await pool.execute(
        `SELECT SUM(marks) AS total FROM past_papers WHERE id IN (${placeholders})`,
        paperIds,
      );
      return Number(rows[0]?.total ?? 0);
    },

    /** @param {any} input */
    async saveExam(input) {
      if (input.id) {
        await pool.execute(
          `UPDATE lecturer_exams
           SET class_id = ?, title = ?, duration_mins = ?, paper_ids_json = ?, custom_questions_json = ?, total_marks = ?
           WHERE id = ?`,
          [
            input.classId,
            input.title,
            input.durationMins,
            JSON.stringify(input.paperIds),
            JSON.stringify(input.custom),
            input.totalMarks,
            input.id,
          ],
        );
        return this.findExamById(input.id);
      }
      const id = randomUUID();
      await pool.execute(
        `INSERT INTO lecturer_exams
          (id, class_id, title, duration_mins, paper_ids_json, custom_questions_json, total_marks, status, scores_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', '[]')`,
        [
          id,
          input.classId,
          input.title,
          input.durationMins,
          JSON.stringify(input.paperIds),
          JSON.stringify(input.custom),
          input.totalMarks,
        ],
      );
      return this.findExamById(id);
    },

    /** @param {string} id @param {Date} releasedAt */
    async releaseExam(id, releasedAt) {
      await pool.execute(
        `UPDATE lecturer_exams SET status = 'released', released_at = ? WHERE id = ?`,
        [releasedAt, id],
      );
      return this.findExamById(id);
    },

    /** @param {string} id */
    async deleteExam(id) {
      await pool.execute(`DELETE FROM lecturer_exams WHERE id = ?`, [id]);
    },

    async listSubmissions() {
      const [rows] = await pool.execute(
        `SELECT * FROM lecturer_submissions ORDER BY submitted_at DESC`,
      );
      return rows.map(mapSubmissionRow);
    },

    /** @param {string} id */
    async findSubmissionById(id) {
      const [rows] = await pool.execute(`SELECT * FROM lecturer_submissions WHERE id = ? LIMIT 1`, [
        id,
      ]);
      return rows[0] ? mapSubmissionRow(rows[0]) : null;
    },

    /** @param {string} id @param {{ mark: number, comment: string, markedAt: Date }} input */
    async markSubmission(id, input) {
      await pool.execute(
        `UPDATE lecturer_submissions SET lecturer_mark = ?, lecturer_comment = ?, marked_at = ? WHERE id = ?`,
        [input.mark, input.comment, input.markedAt, id],
      );
      return this.findSubmissionById(id);
    },

    async listBriefReviews() {
      const [rows] = await pool.execute(`SELECT * FROM lecturer_brief_reviews ORDER BY updated_at DESC`);
      return rows.map((r) => ({
        briefId: r.brief_id,
        status: r.status,
        history: parseJson(r.history_json, []),
      }));
    },

    /** @param {string} briefId */
    async findBriefReview(briefId) {
      const [rows] = await pool.execute(
        `SELECT * FROM lecturer_brief_reviews WHERE brief_id = ? LIMIT 1`,
        [briefId],
      );
      const r = rows[0];
      return r
        ? { briefId: r.brief_id, status: r.status, history: parseJson(r.history_json, []) }
        : null;
    },

    /** @param {{ briefId: string, status: string, history: any[], endorse: boolean, reviewerId: string | null, reviewerLabel: string }} input */
    async saveBriefReview(input) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          `INSERT INTO lecturer_brief_reviews (brief_id, status, history_json)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE status = VALUES(status), history_json = VALUES(history_json)`,
          [input.briefId, input.status, JSON.stringify(input.history)],
        );
        if (input.endorse) {
          await conn.execute(
            `INSERT INTO brief_endorsements (brief_id, reviewer_id, reviewer_label)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE reviewer_id = VALUES(reviewer_id), reviewer_label = VALUES(reviewer_label)`,
            [input.briefId, input.reviewerId, input.reviewerLabel],
          );
        } else {
          await conn.execute(`DELETE FROM brief_endorsements WHERE brief_id = ?`, [input.briefId]);
        }
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
      return this.findBriefReview(input.briefId);
    },

    async listMaterials() {
      const [rows] = await pool.execute(
        `SELECT * FROM lecturer_materials ORDER BY uploaded_at DESC`,
      );
      return rows.map((m) => ({
        id: m.id,
        classId: m.class_id,
        title: m.title,
        uploadedAt: toIso(m.uploaded_at),
        status: m.status,
      }));
    },

    /** @param {{ classId: string, title: string, uploadedAt: Date }} input */
    async addMaterial(input) {
      const id = randomUUID();
      await pool.execute(
        `INSERT INTO lecturer_materials (id, class_id, title, status, uploaded_at)
         VALUES (?, ?, ?, 'uploaded', ?)`,
        [id, input.classId, input.title, input.uploadedAt],
      );
      return {
        id,
        classId: input.classId,
        title: input.title,
        uploadedAt: input.uploadedAt.toISOString(),
        status: "uploaded",
      };
    },

    /** @param {string} documentId @param {{ sourceFile: string, status: string, chunks: any[] }} input */
    async replaceDocumentChunks(documentId, { sourceFile, status, chunks }) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(`DELETE FROM lecturer_document_chunks WHERE document_id = ?`, [
          documentId,
        ]);
        for (let i = 0; i < chunks.length; i += 1) {
          const c = chunks[i];
          await conn.execute(
            `INSERT INTO lecturer_document_chunks
              (id, document_id, source_file, page_number, chunk_order, content, status)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              randomUUID(),
              documentId,
              sourceFile,
              c.pageNumber ?? 0,
              c.chunkOrder ?? i,
              c.content ?? "",
              c.status ?? status,
            ],
          );
        }
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
      return this.listDocumentChunks(documentId);
    },

    /** @param {string} documentId */
    async deleteDocumentChunks(documentId) {
      await pool.execute(`DELETE FROM lecturer_document_chunks WHERE document_id = ?`, [
        documentId,
      ]);
    },

    /**
     * Text chunks of PUBLISHED library materials for a unit, matched to the study unit by
     * code or title. Only verbatim chunks with text are returned.
     * @param {{ unitCode?: string | null, unitName?: string | null, limit?: number }} input
     */
    async findCourseNoteChunks({ unitCode, unitName, limit = 5000 }) {
      const code = String(unitCode ?? "").trim().toLowerCase();
      const name = String(unitName ?? "").trim().toLowerCase();
      const hasUnitFilter = Boolean(code || name);
      const sql = hasUnitFilter
        ? `SELECT c.id, c.document_id, c.source_file, c.page_number, c.chunk_order, c.content,
                  m.title AS material_title, m.lecture_date, m.uploader_role
           FROM lecturer_document_chunks c
           JOIN materials m ON m.id = c.document_id
           JOIN units u ON u.id = m.unit_id
           WHERE m.status = 'PUBLISHED' AND m.review_status = 'APPROVED' AND m.deleted_at IS NULL
             AND c.status = 'verbatim' AND c.content <> ''
             AND (LOWER(u.code) = ? OR LOWER(u.title) = ?)
           ORDER BY COALESCE(m.lecture_date, DATE(m.created_at)) DESC, c.document_id ASC, c.chunk_order ASC
           LIMIT ${Number(limit) | 0}`
        : `SELECT c.id, c.document_id, c.source_file, c.page_number, c.chunk_order, c.content,
                  m.title AS material_title, m.lecture_date, m.uploader_role
           FROM lecturer_document_chunks c
           JOIN materials m ON m.id = c.document_id
           WHERE m.status = 'PUBLISHED' AND m.review_status = 'APPROVED' AND m.deleted_at IS NULL
             AND c.status = 'verbatim' AND c.content <> ''
           ORDER BY COALESCE(m.lecture_date, DATE(m.created_at)) DESC, c.document_id ASC, c.chunk_order ASC
           LIMIT ${Number(limit) | 0}`;
      const params = hasUnitFilter ? [code || "\u0000", name || "\u0000"] : [];
      const [rows] = await pool.execute(sql, params);
      return rows.map((r) => ({
        id: r.id,
        documentId: r.document_id,
        sourceFile: r.source_file,
        pageNumber: Number(r.page_number),
        chunkOrder: Number(r.chunk_order),
        content: r.content,
        materialTitle: r.material_title,
        uploaderRole: r.uploader_role ?? "ADMIN",
        lectureDate: r.lecture_date ? new Date(r.lecture_date).toISOString().slice(0, 10) : null,
      }));
    },

    /** @param {string} documentId */
    async listDocumentChunks(documentId) {
      const [rows] = await pool.execute(
        `SELECT id, document_id, source_file, page_number, chunk_order, content, status
         FROM lecturer_document_chunks WHERE document_id = ? ORDER BY chunk_order ASC`,
        [documentId],
      );
      return rows.map((r) => ({
        id: r.id,
        documentId: r.document_id,
        sourceFile: r.source_file,
        pageNumber: Number(r.page_number),
        chunkOrder: Number(r.chunk_order),
        content: r.content,
        status: r.status,
      }));
    },

    /** @param {string} id */
    async submitMaterialToAdmin(id) {
      await pool.execute(
        `UPDATE lecturer_materials SET status = 'sent_to_admin' WHERE id = ?`,
        [id],
      );
      const [rows] = await pool.execute(`SELECT * FROM lecturer_materials WHERE id = ? LIMIT 1`, [id]);
      const m = rows[0];
      return m
        ? {
            id: m.id,
            classId: m.class_id,
            title: m.title,
            uploadedAt: toIso(m.uploaded_at),
            status: m.status,
          }
        : null;
    },

    async listAnnouncements() {
      const [rows] = await pool.execute(
        `SELECT * FROM lecturer_announcements ORDER BY pinned DESC, created_at DESC`,
      );
      return rows.map((a) => ({
        id: a.id,
        classId: a.class_id,
        title: a.title,
        body: a.body,
        createdAt: toIso(a.created_at),
        pinned: Boolean(a.pinned),
      }));
    },

    /** @param {{ classId: string, title: string, body: string, pinned: boolean, createdAt: Date }} input */
    async createAnnouncement(input) {
      const id = randomUUID();
      await pool.execute(
        `INSERT INTO lecturer_announcements (id, class_id, title, body, pinned, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, input.classId, input.title, input.body, input.pinned ? 1 : 0, input.createdAt],
      );
      return {
        id,
        classId: input.classId,
        title: input.title,
        body: input.body,
        createdAt: input.createdAt.toISOString(),
        pinned: input.pinned,
      };
    },

    /** @param {string} id */
    async deleteAnnouncement(id) {
      await pool.execute(`DELETE FROM lecturer_announcements WHERE id = ?`, [id]);
    },

    /** @param {string} userId @param {string} defaultName */
    async getSettings(userId, defaultName) {
      const [rows] = await pool.execute(
        `SELECT * FROM lecturer_settings WHERE user_id = ? LIMIT 1`,
        [userId],
      );
      const s = rows[0];
      if (!s) {
        return {
          displayName: defaultName,
          title: "Lecturer",
          notifyFlags: true,
          notifySubmissions: true,
          notifyWeeklyDigest: false,
          defaultShareStudentData: false,
        };
      }
      return {
        displayName: s.display_name,
        title: s.title,
        notifyFlags: Boolean(s.notify_flags),
        notifySubmissions: Boolean(s.notify_submissions),
        notifyWeeklyDigest: Boolean(s.notify_weekly_digest),
        defaultShareStudentData: Boolean(s.default_share_student_data),
      };
    },

    /** @param {string} userId @param {any} input */
    async saveSettings(userId, input) {
      await pool.execute(
        `INSERT INTO lecturer_settings
          (user_id, display_name, title, notify_flags, notify_submissions, notify_weekly_digest, default_share_student_data)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           display_name = VALUES(display_name),
           title = VALUES(title),
           notify_flags = VALUES(notify_flags),
           notify_submissions = VALUES(notify_submissions),
           notify_weekly_digest = VALUES(notify_weekly_digest),
           default_share_student_data = VALUES(default_share_student_data)`,
        [
          userId,
          input.displayName,
          input.title,
          input.notifyFlags ? 1 : 0,
          input.notifySubmissions ? 1 : 0,
          input.notifyWeeklyDigest ? 1 : 0,
          input.defaultShareStudentData ? 1 : 0,
        ],
      );
      return this.getSettings(userId, input.displayName);
    },

    async countOpenFlags() {
      const [rows] = await pool.execute(
        `SELECT COUNT(*) AS cnt FROM flagged_answers WHERE status = 'open'`,
      );
      return Number(rows[0]?.cnt ?? 0);
    },

    async countTotalBriefs() {
      const [rows] = await pool.execute(`SELECT COUNT(*) AS cnt FROM case_briefs`);
      return Number(rows[0]?.cnt ?? 0);
    },
  };
}
