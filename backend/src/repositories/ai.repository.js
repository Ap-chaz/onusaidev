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
const toIso = (v) => (v instanceof Date ? v.toISOString() : new Date(v).toISOString());

/** @param {any} row */
function mapMessageRow(row) {
  const dto = {
    id: row.id,
    role: row.role,
    contentMarkdown: row.content_markdown,
    createdAt: toIso(row.created_at),
  };
  if (row.mode) dto.mode = row.mode;
  if (row.unit_id) dto.unitId = row.unit_id;
  if (row.language) dto.language = row.language;
  const sources = parseJson(row.sources_json, null);
  if (sources) dto.sources = sources;
  const verification = parseJson(row.verification_json, null);
  if (verification) dto.verification = verification;
  if (row.topic_id) dto.topicId = row.topic_id;
  if (row.flagged) dto.flagged = true;
  return dto;
}

/** @param {any} row @param {any[]} rounds */
function mapMootSession(row, rounds) {
  const dto = {
    id: row.id,
    problemId: row.problem_id,
    title: row.title,
    unitId: row.unit_id,
    side: row.side,
    issue: row.issue,
    totalRounds: Number(row.total_rounds),
    rounds: rounds.map((r) => ({
      n: Number(r.round_number),
      submission: r.submission,
      opposing: r.opposing_argument,
      benchQuestion: r.bench_question,
      authoritiesUsed: parseJson(r.authorities_used_json, []),
    })),
    authorities: parseJson(row.authorities_json, []),
    status: row.status,
    createdAt: toIso(row.created_at),
  };
  const scorecard = parseJson(row.scorecard_json, null);
  if (scorecard) dto.scorecard = scorecard;
  return dto;
}

/**
 * MySQL 8.4 repository for Phase 6 AI Tutor Chats, Answer Flagging, Solo Moot Court,
 * AI Usage Metering, and Evaluation Logs.
 *
 * @param {import("mysql2/promise").Pool} pool
 */
export function createAiRepository(pool) {
  return {
    /** @param {string} userId */
    async listChats(userId) {
      const [sessions] = await pool.execute(
        `SELECT * FROM ai_chat_sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50`,
        [userId],
      );
      if (!sessions.length) return [];
      const ids = sessions.map((s) => s.id);
      const placeholders = ids.map(() => "?").join(", ");
      const [msgRows] = await pool.execute(
        `SELECT * FROM ai_chat_messages WHERE chat_id IN (${placeholders}) ORDER BY created_at ASC`,
        ids,
      );
      const byChat = new Map();
      for (const m of msgRows) {
        const list = byChat.get(m.chat_id) ?? [];
        list.push(mapMessageRow(m));
        byChat.set(m.chat_id, list);
      }
      return sessions.map((s) => ({
        id: s.id,
        title: s.title,
        unitId: s.unit_id,
        updatedAt: toIso(s.updated_at),
        messages: byChat.get(s.id) ?? [],
      }));
    },

    /** @param {string} chatId @param {string} userId */
    async findChat(chatId, userId) {
      const [rows] = await pool.execute(
        `SELECT * FROM ai_chat_sessions WHERE id = ? AND user_id = ? LIMIT 1`,
        [chatId, userId],
      );
      const s = rows[0];
      if (!s) return null;
      const [msgRows] = await pool.execute(
        `SELECT * FROM ai_chat_messages WHERE chat_id = ? ORDER BY created_at ASC`,
        [chatId],
      );
      return {
        id: s.id,
        title: s.title,
        unitId: s.unit_id,
        updatedAt: toIso(s.updated_at),
        messages: msgRows.map(mapMessageRow),
      };
    },

    /** @param {string} chatId @param {string} userId */
    async deleteChat(chatId, userId) {
      await pool.execute(`DELETE FROM ai_chat_sessions WHERE id = ? AND user_id = ?`, [
        chatId,
        userId,
      ]);
    },

    /**
     * Persist a user question + assistant response inside one transaction.
     * @param {{
     *   chatId: string,
     *   isNew: boolean,
     *   userId: string,
     *   title: string,
     *   unitId: string,
     *   userMessage: any,
     *   assistantMessage: any
     * }} input
     */
    async saveTutorTurn(input) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        if (input.isNew) {
          await conn.execute(
            `INSERT INTO ai_chat_sessions (id, user_id, title, unit_id) VALUES (?, ?, ?, ?)`,
            [input.chatId, input.userId, input.title, input.unitId],
          );
        } else {
          await conn.execute(
            `UPDATE ai_chat_sessions SET updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
            [input.chatId],
          );
        }
        await conn.execute(
          `INSERT INTO ai_chat_messages
            (id, chat_id, role, content_markdown, mode, unit_id, language, created_at)
           VALUES (?, ?, 'user', ?, ?, ?, ?, ?)`,
          [
            input.userMessage.id,
            input.chatId,
            input.userMessage.contentMarkdown,
            input.userMessage.mode,
            input.userMessage.unitId,
            input.userMessage.language,
            new Date(input.userMessage.createdAt),
          ],
        );
        await conn.execute(
          `INSERT INTO ai_chat_messages
            (id, chat_id, role, content_markdown, mode, unit_id, language, sources_json, verification_json, topic_id, created_at)
           VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            input.assistantMessage.id,
            input.chatId,
            input.assistantMessage.contentMarkdown,
            input.assistantMessage.mode,
            input.assistantMessage.unitId,
            input.assistantMessage.language,
            JSON.stringify(input.assistantMessage.sources ?? []),
            JSON.stringify(input.assistantMessage.verification ?? null),
            input.assistantMessage.topicId ?? null,
            new Date(input.assistantMessage.createdAt),
          ],
        );
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
    },

    /** @param {string} messageId @param {string} userId */
    async findMessageForUser(messageId, userId) {
      const [rows] = await pool.execute(
        `SELECT m.*, s.user_id
         FROM ai_chat_messages m
         JOIN ai_chat_sessions s ON s.id = m.chat_id
         WHERE m.id = ? AND s.user_id = ?
         LIMIT 1`,
        [messageId, userId],
      );
      if (!rows[0]) return null;
      const [prevRows] = await pool.execute(
        `SELECT content_markdown FROM ai_chat_messages
         WHERE chat_id = ? AND created_at <= ? AND role = 'user'
         ORDER BY created_at DESC LIMIT 1`,
        [rows[0].chat_id, rows[0].created_at],
      );
      return {
        message: mapMessageRow(rows[0]),
        question: prevRows[0]?.content_markdown ?? "",
      };
    },

    /**
     * Mark message flagged and insert into the shared `flagged_answers` queue (Phase 5A/5C).
     * @param {{ messageId: string, userId: string, question: string, answerPreview: string, reason: string, notes: string }} input
     */
    async flagMessage(input) {
      const flagId = randomUUID();
      const createdAt = new Date();
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(`UPDATE ai_chat_messages SET flagged = 1 WHERE id = ?`, [
          input.messageId,
        ]);
        await conn.execute(
          `INSERT INTO flagged_answers
            (id, message_id, question, answer_preview, reason, student_notes, status, created_by_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
          [
            flagId,
            input.messageId,
            input.question.slice(0, 500),
            input.answerPreview.slice(0, 500),
            input.reason,
            input.notes.slice(0, 1000),
            input.userId,
            createdAt,
          ],
        );
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
      return {
        id: flagId,
        messageId: input.messageId,
        question: input.question,
        answerPreview: input.answerPreview,
        reason: input.reason,
        studentNotes: input.notes,
        status: "open",
        createdAt: createdAt.toISOString(),
      };
    },

    /** @param {string} userId */
    async getUserQueriesToday(userId) {
      const [rows] = await pool.execute(
        `SELECT queries_used FROM user_daily_usage WHERE usage_date = CURDATE() AND user_id = ? LIMIT 1`,
        [userId],
      );
      return Number(rows[0]?.queries_used ?? 0);
    },

    /** @param {{ userId: string, cached: boolean, spendKes: number }} entry */
    async recordQueryUsage(entry) {
      await pool.execute(
        `INSERT INTO user_daily_usage (usage_date, user_id, queries_used)
         VALUES (CURDATE(), ?, 1)
         ON DUPLICATE KEY UPDATE queries_used = queries_used + 1`,
        [entry.userId],
      );
      await pool.execute(
        `INSERT INTO ai_usage_daily (usage_date, total_queries, cached_queries, spend_kes)
         VALUES (CURDATE(), 1, ?, ?)
         ON DUPLICATE KEY UPDATE
           total_queries = total_queries + 1,
           cached_queries = cached_queries + VALUES(cached_queries),
           spend_kes = spend_kes + VALUES(spend_kes)`,
        [entry.cached ? 1 : 0, entry.spendKes],
      );
    },

    /** @param {any} entry */
    async recordEvaluation(entry) {
      await pool.execute(
        `INSERT INTO ai_evaluation_records
          (id, chat_id, message_id, user_id, provider, model_name, unit_id, mode, retrieved_source_ids_json, verification_status, latency_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          randomUUID(),
          entry.chatId,
          entry.messageId,
          entry.userId,
          entry.provider,
          entry.modelName,
          entry.unitId,
          entry.mode,
          JSON.stringify(entry.sourceIds ?? []),
          entry.verificationStatus,
          entry.latencyMs ?? 0,
        ],
      );
    },

    /** @param {string} cacheKey */
    async findCachedAnswer(cacheKey) {
      const [rows] = await pool.execute(
        `SELECT content_markdown, verification_json, provider, model_name
         FROM ai_answer_cache
         WHERE cache_key = ? AND expires_at > NOW(3)
         LIMIT 1`,
        [cacheKey],
      );
      if (!rows.length) return null;
      await pool.execute(
        `UPDATE ai_answer_cache SET hit_count = hit_count + 1 WHERE cache_key = ?`,
        [cacheKey],
      );
      const row = rows[0];
      return {
        contentMarkdown: row.content_markdown,
        verification: parseJson(row.verification_json, { status: "verified" }),
        provider: row.provider,
        modelName: row.model_name,
      };
    },

    /**
     * @param {{
     *   cacheKey: string,
     *   unitId: string,
     *   mode: string,
     *   language: string,
     *   provider: string,
     *   modelName: string,
     *   contentMarkdown: string,
     *   verification: Record<string, unknown>,
     *   ttlHours?: number
     * }} entry
     */
    async saveCachedAnswer(entry) {
      const ttlHours = Math.max(1, Math.min(24 * 30, Number(entry.ttlHours ?? 168)));
      await pool.execute(
        `INSERT INTO ai_answer_cache
          (cache_key, unit_id, mode, language, provider, model_name, content_markdown, verification_json, hit_count, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, DATE_ADD(NOW(3), INTERVAL ? HOUR))
         ON DUPLICATE KEY UPDATE
           provider = VALUES(provider),
           model_name = VALUES(model_name),
           content_markdown = VALUES(content_markdown),
           verification_json = VALUES(verification_json),
           expires_at = VALUES(expires_at)`,
        [
          entry.cacheKey,
          entry.unitId,
          entry.mode,
          entry.language,
          entry.provider,
          entry.modelName,
          entry.contentMarkdown,
          JSON.stringify(entry.verification ?? { status: "verified" }),
          ttlHours,
        ],
      );
    },

    // ---- Solo Moot Court ----------------------------------------------------------------------

    /** @param {string} userId */
    async listMootSessions(userId) {
      const [sessions] = await pool.execute(
        `SELECT * FROM moot_sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
        [userId],
      );
      if (!sessions.length) return [];
      const ids = sessions.map((s) => s.id);
      const placeholders = ids.map(() => "?").join(", ");
      const [roundRows] = await pool.execute(
        `SELECT * FROM moot_rounds WHERE session_id IN (${placeholders}) ORDER BY round_number ASC`,
        ids,
      );
      const bySession = new Map();
      for (const r of roundRows) {
        const list = bySession.get(r.session_id) ?? [];
        list.push(r);
        bySession.set(r.session_id, list);
      }
      return sessions.map((s) => mapMootSession(s, bySession.get(s.id) ?? []));
    },

    /** @param {string} sessionId @param {string} userId */
    async findMootSession(sessionId, userId) {
      const [rows] = await pool.execute(
        `SELECT * FROM moot_sessions WHERE id = ? AND user_id = ? LIMIT 1`,
        [sessionId, userId],
      );
      const s = rows[0];
      if (!s) return null;
      const [rounds] = await pool.execute(
        `SELECT * FROM moot_rounds WHERE session_id = ? ORDER BY round_number ASC`,
        [sessionId],
      );
      return mapMootSession(s, rounds);
    },

    /** @param {any} input */
    async createMootSession(input) {
      await pool.execute(
        `INSERT INTO moot_sessions
          (id, user_id, problem_id, title, unit_id, side, issue, total_rounds, status, authorities_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
        [
          input.id,
          input.userId,
          input.problemId,
          input.title,
          input.unitId,
          input.side,
          input.issue,
          input.totalRounds,
          JSON.stringify(input.authorities),
        ],
      );
      return this.findMootSession(input.id, input.userId);
    },

    /** @param {{ sessionId: string, userId: string, roundNumber: number, submission: string, opposing: string, benchQuestion: string, authoritiesUsed: string[], nextAuthorities: any[], nextStatus: string, scorecard: any | null }} input */
    async addMootRound(input) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          `INSERT INTO moot_rounds (id, session_id, round_number, submission, opposing_argument, bench_question, authorities_used_json)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            randomUUID(),
            input.sessionId,
            input.roundNumber,
            input.submission,
            input.opposing,
            input.benchQuestion,
            JSON.stringify(input.authoritiesUsed),
          ],
        );
        await conn.execute(
          `UPDATE moot_sessions
           SET authorities_json = ?, status = ?, scorecard_json = ?
           WHERE id = ? AND user_id = ?`,
          [
            JSON.stringify(input.nextAuthorities),
            input.nextStatus,
            input.scorecard ? JSON.stringify(input.scorecard) : null,
            input.sessionId,
            input.userId,
          ],
        );
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
      return this.findMootSession(input.sessionId, input.userId);
    },

    /** @param {{ query: string, issueTag: string, unitId?: string | null }} entry */
    async logCorpusGap(entry) {
      await pool.execute(
        `INSERT INTO corpus_gaps (id, query_text, issue_tag, unit_id) VALUES (?, ?, ?, ?)`,
        [randomUUID(), entry.query, entry.issueTag, entry.unitId ?? null],
      );
    },

    /** @param {string} sessionId @param {string} userId */
    async deleteMootSession(sessionId, userId) {
      await pool.execute(`DELETE FROM moot_sessions WHERE id = ? AND user_id = ?`, [
        sessionId,
        userId,
      ]);
    },
  };
}
