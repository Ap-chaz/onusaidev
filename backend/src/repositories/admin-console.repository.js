import { randomUUID } from "node:crypto";

/**
 * Format a Date or YYYY-MM-DD value as ISO date (YYYY-MM-DD).
 * @param {Date | string} value
 * @returns {string}
 */
function toIsoDate(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

/**
 * Format a Date or datetime value as ISO timestamp.
 * @param {Date | string} value
 * @returns {string}
 */
function toIsoTimestamp(value) {
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

/**
 * Map a corpus_documents row and its history entries to the frontend CorpusDocument DTO.
 * @param {any} row
 * @param {{ at: string, actor: string, change: string }[]} history
 */
function mapDocumentRow(row, history = []) {
  const doc = {
    id: row.id,
    title: row.title,
    type: row.doc_type,
    unitId: row.unit_id,
    citation: row.citation,
    courtOrBody: row.court_or_body,
    year: Number(row.doc_year),
    licenceNote: row.licence_note,
    chunkCount: Number(row.chunk_count),
    lastCheckedAt: toIsoDate(row.last_checked_at),
    status: row.status,
    history,
  };
  if (row.source_url) doc.sourceUrl = row.source_url;
  if (row.doc_type === "case" && row.treatment) doc.treatment = row.treatment;
  return doc;
}

/** @param {any} row */
function mapFlagRow(row) {
  const item = {
    id: row.id,
    messageId: row.message_id,
    question: row.question,
    answerPreview: row.answer_preview,
    reason: row.reason,
    studentNotes: row.student_notes ?? "",
    status: row.status,
    createdAt: toIsoTimestamp(row.created_at),
  };
  if (row.reviewer_note !== null && row.reviewer_note !== undefined) {
    item.reviewerNote = row.reviewer_note;
  }
  if (row.added_to_eval) item.addedToEval = true;
  if (row.resolved_at) item.resolvedAt = toIsoTimestamp(row.resolved_at);
  if (row.classification) item.classification = row.classification;
  if (row.assignee_id) item.assigneeId = row.assignee_id;
  if (row.assignee_name) item.assigneeName = row.assignee_name;
  return item;
}

/** @param {any} row */
function mapInstitutionRow(row) {
  return {
    id: row.id,
    name: row.name,
    plan: row.plan ?? "free",
    status: row.status ?? "active",
    seatLimit: Number(row.seat_limit ?? 50),
    students: Number(row.student_count ?? 0),
    lecturers: Number(row.lecturer_count ?? 0),
    queries30d: Number(row.queries_30d ?? 0),
    contact: row.contact ?? "",
  };
}

/** @param {string} name */
function slugify(name) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 110) || "institution"
  );
}

const DOC_UPDATABLE = Object.freeze({
  title: "title",
  unitId: "unit_id",
  citation: "citation",
  courtOrBody: "court_or_body",
  year: "doc_year",
  licenceNote: "licence_note",
  sourceUrl: "source_url",
  status: "status",
  treatment: "treatment",
  lastCheckedAt: "last_checked_at",
});

/**
 * MySQL 8.4 repository for Admin Console modules (corpus registry, sync log,
 * flag queue, eval suite, usage metrics, and institution billing).
 *
 * @param {import("mysql2/promise").Pool} pool
 */
export function createAdminConsoleRepository(pool) {
  /** @param {string} docId */
  async function loadHistoryForDoc(docId) {
    const [rows] = await pool.execute(
      `SELECT actor_name, change_summary, created_at
       FROM corpus_document_history
       WHERE document_id = ?
       ORDER BY created_at DESC`,
      [docId],
    );
    return rows.map((r) => ({
      at: toIsoTimestamp(r.created_at),
      actor: r.actor_name,
      change: r.change_summary,
    }));
  }

  return {
    async listDocuments() {
      const [docs] = await pool.execute(
        `SELECT * FROM corpus_documents ORDER BY created_at DESC`,
      );
      const [historyRows] = await pool.execute(
        `SELECT document_id, actor_name, change_summary, created_at
         FROM corpus_document_history
         ORDER BY created_at DESC`,
      );
      const byDoc = new Map();
      for (const h of historyRows) {
        const list = byDoc.get(h.document_id) ?? [];
        list.push({
          at: toIsoTimestamp(h.created_at),
          actor: h.actor_name,
          change: h.change_summary,
        });
        byDoc.set(h.document_id, list);
      }
      return docs.map((d) => mapDocumentRow(d, byDoc.get(d.id) ?? []));
    },

    /** @param {string} id */
    async findDocumentById(id) {
      const [rows] = await pool.execute(
        `SELECT * FROM corpus_documents WHERE id = ? LIMIT 1`,
        [id],
      );
      const row = rows[0];
      if (!row) return null;
      const history = await loadHistoryForDoc(id);
      return mapDocumentRow(row, history);
    },

    /**
     * @param {{
     *   id: string, title: string, type: string, unitId: string, citation: string,
     *   courtOrBody: string, year: number, licenceNote: string, sourceUrl?: string,
     *   lastCheckedAt: string, status: string
     * }} doc
     * @param {{ actorId: string | null, actorName: string, changeSummary: string }} history
     */
    async createDocument(doc, history) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          `INSERT INTO corpus_documents
            (id, title, doc_type, unit_id, citation, court_or_body, doc_year, licence_note, source_url, chunk_count, last_checked_at, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
          [
            doc.id,
            doc.title,
            doc.type,
            doc.unitId,
            doc.citation,
            doc.courtOrBody,
            doc.year,
            doc.licenceNote,
            doc.sourceUrl ?? null,
            doc.lastCheckedAt,
            doc.status,
          ],
        );
        await conn.execute(
          `INSERT INTO corpus_document_history (id, document_id, actor_id, actor_name, change_summary)
           VALUES (?, ?, ?, ?, ?)`,
          [randomUUID(), doc.id, history.actorId, history.actorName, history.changeSummary],
        );
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
      return this.findDocumentById(doc.id);
    },

    /**
     * @param {string} id
     * @param {Record<string, any>} patch
     * @param {{ actorId: string | null, actorName: string, changeSummary: string }} history
     */
    async updateDocument(id, patch, history) {
      const sets = [];
      const values = [];
      for (const [key, col] of Object.entries(DOC_UPDATABLE)) {
        if (key in patch) {
          sets.push(`${col} = ?`);
          values.push(patch[key] === undefined ? null : patch[key]);
        }
      }
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        if (sets.length > 0) {
          values.push(id);
          await conn.execute(`UPDATE corpus_documents SET ${sets.join(", ")} WHERE id = ?`, values);
        }
        await conn.execute(
          `INSERT INTO corpus_document_history (id, document_id, actor_id, actor_name, change_summary)
           VALUES (?, ?, ?, ?, ?)`,
          [randomUUID(), id, history.actorId, history.actorName, history.changeSummary],
        );
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
      return this.findDocumentById(id);
    },

    /** @param {string} id */
    async deleteDocument(id) {
      const [result] = await pool.execute(`DELETE FROM corpus_documents WHERE id = ?`, [id]);
      return Number(result.affectedRows ?? 0) > 0;
    },

    async listIndexedDocuments() {
      const [rows] = await pool.execute(
        `SELECT id, title, doc_type, unit_id, citation FROM corpus_documents WHERE status = 'indexed'`,
      );
      return rows.map((r) => ({
        id: r.id,
        title: r.title,
        type: r.doc_type,
        unitId: r.unit_id,
        citation: r.citation,
      }));
    },

    async listSyncLogs() {
      const [rows] = await pool.execute(
        `SELECT id, ran_at, status, added_count, updated_count, note
         FROM corpus_sync_logs
         ORDER BY ran_at DESC
         LIMIT 25`,
      );
      return rows.map((r) => ({
        id: r.id,
        ranAt: toIsoTimestamp(r.ran_at),
        status: r.status,
        added: Number(r.added_count),
        updated: Number(r.updated_count),
        note: r.note,
      }));
    },

    async listFlags() {
      const [rows] = await pool.execute(
        `SELECT * FROM flagged_answers ORDER BY created_at DESC LIMIT 200`,
      );
      return rows.map(mapFlagRow);
    },

    /** @param {string} id */
    async findFlagById(id) {
      const [rows] = await pool.execute(
        `SELECT * FROM flagged_answers WHERE id = ? LIMIT 1`,
        [id],
      );
      return rows[0] ? mapFlagRow(rows[0]) : null;
    },

    async listStaffAssignees() {
      const [rows] = await pool.execute(
        `SELECT id, full_name, role
         FROM users
         WHERE role IN ('ADMIN', 'LECTURER') AND status != 'SUSPENDED'
         ORDER BY full_name ASC`,
      );
      return rows.map((r) => ({
        id: r.id,
        name: r.full_name,
        role: r.role.toLowerCase(),
      }));
    },

    /**
     * @param {string} id
     * @param {{
     *   status: string,
     *   reviewerNote: string,
     *   addToEval?: boolean,
     *   classification?: string,
     *   assigneeId?: string | null,
     *   assigneeName?: string | null,
     *   resolvedAt: Date | null,
     *   question: string
     * }} patch
     */
    async updateFlag(id, patch) {
      const sets = ["status = ?", "reviewer_note = ?", "resolved_at = ?"];
      const values = [patch.status, patch.reviewerNote, patch.resolvedAt];
      if (patch.addToEval) {
        sets.push("added_to_eval = 1");
      }
      if (patch.classification !== undefined) {
        sets.push("classification = ?");
        values.push(patch.classification);
      }
      if ("assigneeId" in patch) {
        sets.push("assignee_id = ?", "assignee_name = ?");
        values.push(patch.assigneeId ?? null, patch.assigneeName ?? null);
      }
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          `UPDATE flagged_answers SET ${sets.join(", ")} WHERE id = ?`,
          [...values, id],
        );
        if (patch.addToEval) {
          await conn.execute(
            `INSERT INTO eval_cases (id, question, unit_id, expected_key, match_keywords, origin, flag_id, active)
             VALUES (?, ?, 'contract', 'verified', '', 'flag', ?, 1)
             ON DUPLICATE KEY UPDATE active = 1, question = VALUES(question)`,
            [`flag-${id}`, patch.question.slice(0, 500), id],
          );
        }
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
      return this.findFlagById(id);
    },

    async getLatestEvalRun() {
      const [runs] = await pool.execute(
        `SELECT id, ran_at, total_cases, passed_cases, pass_rate
         FROM eval_runs
         ORDER BY ran_at DESC
         LIMIT 1`,
      );
      const run = runs[0];
      if (!run) return null;
      const [results] = await pool.execute(
        `SELECT case_key, question, unit_id, expected_key, actual_key, passed, origin
         FROM eval_run_results
         WHERE run_id = ?`,
        [run.id],
      );
      return {
        ranAt: toIsoTimestamp(run.ran_at),
        total: Number(run.total_cases),
        passed: Number(run.passed_cases),
        passRate: Number(run.pass_rate),
        results: results.map((r) => ({
          id: r.case_key,
          question: r.question,
          unitId: r.unit_id,
          expected: r.expected_key,
          actual: r.actual_key,
          passed: Boolean(r.passed),
          origin: r.origin,
        })),
      };
    },

    async listEvalHistory() {
      const [rows] = await pool.execute(
        `SELECT ran_at, total_cases, passed_cases, pass_rate
         FROM eval_runs
         ORDER BY ran_at DESC
         LIMIT 20`,
      );
      return rows
        .slice()
        .reverse()
        .map((r) => ({
          ranAt: toIsoTimestamp(r.ran_at),
          total: Number(r.total_cases),
          passed: Number(r.passed_cases),
          passRate: Number(r.pass_rate),
        }));
    },

    async listActiveEvalCases() {
      const [rows] = await pool.execute(
        `SELECT id, question, unit_id, expected_key, match_keywords, origin
         FROM eval_cases
         WHERE active = 1
         ORDER BY created_at ASC`,
      );
      return rows.map((r) => ({
        id: r.id,
        question: r.question,
        unitId: r.unit_id,
        expected: r.expected_key,
        matchKeywords: r.match_keywords ?? "",
        origin: r.origin,
      }));
    },

    /**
     * @param {{
     *   id: string,
     *   ranAt: Date,
     *   triggeredById: string | null,
     *   total: number,
     *   passed: number,
     *   passRate: number,
     *   results: { id: string, question: string, unitId: string, expected: string, actual: string, passed: boolean, origin: string }[]
     * }} run
     */
    async saveEvalRun(run) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          `INSERT INTO eval_runs (id, ran_at, triggered_by_id, total_cases, passed_cases, pass_rate)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [run.id, run.ranAt, run.triggeredById, run.total, run.passed, run.passRate],
        );
        for (const r of run.results) {
          await conn.execute(
            `INSERT INTO eval_run_results (id, run_id, case_key, question, unit_id, expected_key, actual_key, passed, origin)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              randomUUID(),
              run.id,
              r.id,
              r.question,
              r.unitId,
              r.expected,
              r.actual,
              r.passed ? 1 : 0,
              r.origin ?? "suite",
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
      return {
        ranAt: run.ranAt.toISOString(),
        total: run.total,
        passed: run.passed,
        passRate: run.passRate,
        results: run.results,
      };
    },

    async getUsageSettings() {
      await pool.execute(`INSERT IGNORE INTO usage_settings (id) VALUES (1)`);
      const [rows] = await pool.execute(
        `SELECT daily_budget_kes, alert_threshold_pct, student_daily_limit, lecturer_daily_limit
         FROM usage_settings WHERE id = 1 LIMIT 1`,
      );
      const r = rows[0] ?? {};
      return {
        dailyBudgetKes: Number(r.daily_budget_kes ?? 2500),
        alertThresholdPct: Number(r.alert_threshold_pct ?? 80),
        studentDailyLimit: Number(r.student_daily_limit ?? 4),
        lecturerDailyLimit: Number(r.lecturer_daily_limit ?? 100),
      };
    },

    /** @param {Partial<{ dailyBudgetKes: number, alertThresholdPct: number, studentDailyLimit: number, lecturerDailyLimit: number }>} patch */
    async updateUsageSettings(patch) {
      const current = await this.getUsageSettings();
      const next = { ...current, ...patch };
      await pool.execute(
        `INSERT INTO usage_settings (id, daily_budget_kes, alert_threshold_pct, student_daily_limit, lecturer_daily_limit)
         VALUES (1, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           daily_budget_kes = VALUES(daily_budget_kes),
           alert_threshold_pct = VALUES(alert_threshold_pct),
           student_daily_limit = VALUES(student_daily_limit),
           lecturer_daily_limit = VALUES(lecturer_daily_limit)`,
        [
          next.dailyBudgetKes,
          next.alertThresholdPct,
          next.studentDailyLimit,
          next.lecturerDailyLimit,
        ],
      );
      return next;
    },

    async listDailyUsage() {
      const [rows] = await pool.execute(
        `SELECT usage_date, total_queries, cached_queries, spend_kes
         FROM ai_usage_daily
         ORDER BY usage_date DESC
         LIMIT 14`,
      );
      return rows
        .slice()
        .reverse()
        .map((r) => ({
          date: toIsoDate(r.usage_date),
          queries: Number(r.total_queries),
          cached: Number(r.cached_queries),
          spendKes: Number(r.spend_kes),
        }));
    },

    async listUserRateLimitsToday() {
      const [rows] = await pool.execute(
        `SELECT u.id AS user_id, u.full_name, u.role, COALESCE(udu.queries_used, 0) AS used
         FROM users u
         LEFT JOIN user_daily_usage udu
           ON udu.user_id = u.id AND udu.usage_date = CURDATE()
         WHERE u.status != 'SUSPENDED'
         ORDER BY u.created_at DESC
         LIMIT 50`,
      );
      return rows.map((r) => ({
        userId: r.user_id,
        name: r.full_name,
        role: r.role.toLowerCase(),
        used: Number(r.used ?? 0),
      }));
    },

    async listInstitutions() {
      const [rows] = await pool.execute(
        `SELECT i.id, i.name,
                ia.plan, ia.status, ia.seat_limit, ia.queries_30d, ia.contact,
                SUM(CASE WHEN u.role = 'STUDENT' AND u.status != 'SUSPENDED' THEN 1 ELSE 0 END) AS student_count,
                SUM(CASE WHEN u.role = 'LECTURER' AND u.status != 'SUSPENDED' THEN 1 ELSE 0 END) AS lecturer_count
         FROM institutions i
         LEFT JOIN institution_accounts ia ON ia.institution_id = i.id
         LEFT JOIN users u ON u.institution_id = i.id
         GROUP BY i.id, i.name, ia.plan, ia.status, ia.seat_limit, ia.queries_30d, ia.contact
         ORDER BY i.name ASC`,
      );
      return rows.map(mapInstitutionRow);
    },

    /** @param {string} id */
    async findInstitutionById(id) {
      const [rows] = await pool.execute(
        `SELECT i.id, i.name,
                ia.plan, ia.status, ia.seat_limit, ia.queries_30d, ia.contact,
                SUM(CASE WHEN u.role = 'STUDENT' AND u.status != 'SUSPENDED' THEN 1 ELSE 0 END) AS student_count,
                SUM(CASE WHEN u.role = 'LECTURER' AND u.status != 'SUSPENDED' THEN 1 ELSE 0 END) AS lecturer_count
         FROM institutions i
         LEFT JOIN institution_accounts ia ON ia.institution_id = i.id
         LEFT JOIN users u ON u.institution_id = i.id
         WHERE i.id = ?
         GROUP BY i.id, i.name, ia.plan, ia.status, ia.seat_limit, ia.queries_30d, ia.contact
         LIMIT 1`,
        [id],
      );
      return rows[0] ? mapInstitutionRow(rows[0]) : null;
    },

    /**
     * Resolve an existing institution by name (or create it if missing) so invited
     * users get a real relational institution_id.
     * @param {string} name
     * @returns {Promise<{ id: string, name: string } | null>}
     */
    async findOrCreateInstitutionByName(name) {
      const trimmed = name.trim();
      if (!trimmed || trimmed.toLowerCase() === "unassigned") return null;
      const slug = slugify(trimmed);
      const [existing] = await pool.execute(
        `SELECT id, name FROM institutions WHERE slug = ? OR LOWER(name) = LOWER(?) LIMIT 1`,
        [slug, trimmed],
      );
      if (existing[0]) return { id: existing[0].id, name: existing[0].name };
      const id = randomUUID();
      await pool.execute(
        `INSERT INTO institutions (id, name, slug, country) VALUES (?, ?, ?, 'Kenya')`,
        [id, trimmed, slug],
      );
      await pool.execute(
        `INSERT IGNORE INTO institution_accounts (institution_id, plan, status, seat_limit, queries_30d, contact)
         VALUES (?, 'free', 'active', 50, 0, '')`,
        [id],
      );
      return { id, name: trimmed };
    },

    /**
     * @param {string} institutionId
     * @param {{ plan?: string, status?: string, seatLimit?: number }} patch
     */
    async updateInstitutionAccount(institutionId, patch) {
      const current = await this.findInstitutionById(institutionId);
      if (!current) return null;
      const plan = patch.plan ?? current.plan;
      const status = patch.status ?? current.status;
      const seatLimit = patch.seatLimit ?? current.seatLimit;
      await pool.execute(
        `INSERT INTO institution_accounts (institution_id, plan, status, seat_limit, queries_30d, contact)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           plan = VALUES(plan),
           status = VALUES(status),
           seat_limit = VALUES(seat_limit)`,
        [institutionId, plan, status, seatLimit, current.queries30d, current.contact],
      );
      return this.findInstitutionById(institutionId);
    },

    /**
     * List M-Pesa payment transactions joined with user details plus revenue summary.
     * @param {{ status?: string, q?: string }} [filters]
     */
    async listPayments({ status, q } = {}) {
      const [summaryRows] = await pool.execute(
        `SELECT
           COALESCE(SUM(CASE WHEN status IN ('completed', 'confirmed') THEN amount_kes ELSE 0 END), 0) AS total_revenue_kes,
           SUM(CASE WHEN status IN ('completed', 'confirmed') THEN 1 ELSE 0 END) AS confirmed_count,
           SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
           SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_count
         FROM payment_transactions`,
      );
      const [activePassRows] = await pool.execute(
        `SELECT COUNT(*) AS active_paid_passes
         FROM users
         WHERE plan_tier IN ('exam_pass', 'semester_pass', 'annual_pro')
           AND (plan_expires_at IS NULL OR plan_expires_at > NOW())`,
      );

      const conditions = [];
      const params = [];
      if (status && status !== "all") {
        if (status === "completed" || status === "confirmed") {
          conditions.push("pt.status IN ('completed', 'confirmed')");
        } else {
          conditions.push("pt.status = ?");
          params.push(status);
        }
      }
      if (q && q.trim()) {
        const like = `%${q.trim().toLowerCase()}%`;
        conditions.push(
          "(LOWER(COALESCE(u.full_name, '')) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ? OR LOWER(COALESCE(pt.phone_number, '')) LIKE ? OR LOWER(COALESCE(pt.mpesa_receipt, '')) LIKE ?)",
        );
        params.push(like, like, like, like);
      }
      const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      const [rows] = await pool.execute(
        `SELECT pt.checkout_id, pt.user_id, pt.plan_id, pt.billing_cycle, pt.phone_number,
                pt.amount_kes, pt.status, pt.mpesa_receipt, pt.status_message, pt.created_at,
                u.full_name, u.email
         FROM payment_transactions pt
         LEFT JOIN users u ON u.id = pt.user_id
         ${where}
         ORDER BY pt.created_at DESC
         LIMIT 200`,
        params,
      );

      const s = summaryRows[0] ?? {};
      const ap = activePassRows[0] ?? {};
      return {
        summary: {
          totalRevenueKes: Number(s.total_revenue_kes ?? 0),
          confirmedCount: Number(s.confirmed_count ?? 0),
          pendingCount: Number(s.pending_count ?? 0),
          failedCount: Number(s.failed_count ?? 0),
          activePaidPasses: Number(ap.active_paid_passes ?? 0),
        },
        payments: rows.map((r) => ({
          checkoutId: r.checkout_id,
          userId: r.user_id,
          userName: r.full_name ?? "Unknown User",
          userEmail: r.email ?? "",
          phoneNumber: r.phone_number,
          planId: r.plan_id,
          billingCycle: r.billing_cycle,
          amountKes: Number(r.amount_kes),
          status: r.status,
          receipt: r.mpesa_receipt ?? null,
          message: r.status_message ?? "",
          createdAt:
            r.created_at instanceof Date
              ? r.created_at.toISOString()
              : r.created_at
                ? new Date(r.created_at).toISOString()
                : "",
        })),
      };
    },
  };
}
