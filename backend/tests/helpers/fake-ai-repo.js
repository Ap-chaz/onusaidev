import { randomUUID } from "node:crypto";
import { hashQuestionText } from "../../src/repositories/ai.repository.js";

/**
 * In-memory Legal AI & Solo Moot repository for Vitest/Supertest tests.
 * Shares `flags` store with `createFakeAdminConsoleRepo` when provided.
 *
 * @param {{ flags?: any[] }} [state]
 */
export function createFakeAiRepo({ flags = [] } = {}) {
  const chats = new Map();
  const mootSessions = new Map();
  const userQueriesToday = new Map();
  const evalRecords = [];
  /** @type {Array<{ id: string, query: string, issueTag: string, unitId: string | null, createdAt: string }>} */
  const corpusGaps = [];
  /** @type {Map<string, any>} */
  const reviewedAnswers = new Map();
  /** @type {Array<any>} */
  const corpusSuggestions = [];

  return {
    async listChats(userId) {
      return [...chats.values()]
        .filter((c) => c.userId === userId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map(({ userId: _u, ...rest }) => structuredClone(rest));
    },

    async findChat(chatId, userId) {
      const c = chats.get(chatId);
      if (!c || c.userId !== userId) return null;
      const { userId: _u, ...rest } = c;
      return structuredClone(rest);
    },

    async deleteChat(chatId, userId) {
      const c = chats.get(chatId);
      if (c && c.userId === userId) chats.delete(chatId);
    },

    async saveTutorTurn(input) {
      let c = chats.get(input.chatId);
      if (!c) {
        c = {
          id: input.chatId,
          userId: input.userId,
          title: input.title,
          unitId: input.unitId,
          updatedAt: input.assistantMessage.createdAt,
          messages: [],
        };
        chats.set(c.id, c);
      } else {
        c.updatedAt = input.assistantMessage.createdAt;
      }
      c.messages.push(structuredClone(input.userMessage), structuredClone(input.assistantMessage));
    },

    async findMessageForUser(messageId, userId) {
      for (const c of chats.values()) {
        if (c.userId !== userId) continue;
        const idx = c.messages.findIndex((m) => m.id === messageId);
        if (idx !== -1) {
          const prevUser = [...c.messages.slice(0, idx)].reverse().find((m) => m.role === "user");
          return {
            message: structuredClone(c.messages[idx]),
            question: prevUser?.contentMarkdown ?? "",
          };
        }
      }
      return null;
    },

    async flagMessage(input) {
      for (const c of chats.values()) {
        const msg = c.messages.find((m) => m.id === input.messageId);
        if (msg) msg.flagged = true;
      }
      const flag = {
        id: randomUUID(),
        messageId: input.messageId,
        question: input.question,
        answerPreview: input.answerPreview,
        reason: input.reason,
        studentNotes: input.notes,
        status: "open",
        createdAt: new Date().toISOString(),
      };
      flags.unshift(flag);
      return structuredClone(flag);
    },

    async getUserQueriesToday(userId) {
      return userQueriesToday.get(userId) ?? 0;
    },

    async recordQueryUsage(entry) {
      userQueriesToday.set(entry.userId, (userQueriesToday.get(entry.userId) ?? 0) + 1);
    },

    async recordEvaluation(entry) {
      evalRecords.push(structuredClone(entry));
    },

    async findCachedAnswer(cacheKey) {
      const hit = this._answerCache?.get(cacheKey);
      if (!hit || hit.expiresAt <= Date.now()) return null;
      hit.hitCount += 1;
      return structuredClone({
        contentMarkdown: hit.contentMarkdown,
        verification: hit.verification,
        provider: hit.provider,
        modelName: hit.modelName,
      });
    },

    async saveCachedAnswer(entry) {
      if (!this._answerCache) this._answerCache = new Map();
      const ttlMs = Math.max(1, Number(entry.ttlHours ?? 168)) * 3600_000;
      this._answerCache.set(entry.cacheKey, {
        ...structuredClone(entry),
        hitCount: 0,
        expiresAt: Date.now() + ttlMs,
      });
    },

    async listMootSessions(userId) {
      return [...mootSessions.values()]
        .filter((s) => s.userId === userId)
        .map(({ userId: _u, ...rest }) => structuredClone(rest));
    },

    async findMootSession(sessionId, userId) {
      const s = mootSessions.get(sessionId);
      if (!s || s.userId !== userId) return null;
      const { userId: _u, ...rest } = s;
      return structuredClone(rest);
    },

    async createMootSession(input) {
      const s = {
        id: input.id,
        userId: input.userId,
        problemId: input.problemId,
        title: input.title,
        unitId: input.unitId,
        side: input.side,
        issue: input.issue,
        totalRounds: input.totalRounds,
        rounds: [],
        authorities: structuredClone(input.authorities),
        status: "active",
        createdAt: new Date().toISOString(),
      };
      mootSessions.set(s.id, s);
      const { userId: _u, ...rest } = s;
      return structuredClone(rest);
    },

    async addMootRound(input) {
      const s = mootSessions.get(input.sessionId);
      if (!s || s.userId !== input.userId) return null;
      s.rounds.push({
        n: input.roundNumber,
        submission: input.submission,
        opposing: input.opposing,
        benchQuestion: input.benchQuestion,
        authoritiesUsed: input.authoritiesUsed,
      });
      s.authorities = structuredClone(input.nextAuthorities);
      s.status = input.nextStatus;
      if (input.scorecard) s.scorecard = structuredClone(input.scorecard);
      const { userId: _u, ...rest } = s;
      return structuredClone(rest);
    },

    async deleteMootSession(sessionId, userId) {
      const s = mootSessions.get(sessionId);
      if (s && s.userId === userId) mootSessions.delete(sessionId);
    },

    async logCorpusGap(entry) {
      corpusGaps.push({
        id: randomUUID(),
        query: entry.query,
        issueTag: entry.issueTag,
        unitId: entry.unitId ?? null,
        createdAt: new Date().toISOString(),
      });
    },

    async findReviewedAnswerByHash(questionHash) {
      for (const row of reviewedAnswers.values()) {
        if (row.questionHash === questionHash) return structuredClone(row);
      }
      return null;
    },

    async findReviewedAnswerByQuestionId(questionId) {
      for (const row of reviewedAnswers.values()) {
        if (row.questionId === questionId) return structuredClone(row);
      }
      return null;
    },

    async getReviewedAnswerById(id) {
      const row = reviewedAnswers.get(id);
      return row ? structuredClone(row) : null;
    },

    async listReviewedAnswers(filter = {}) {
      return [...reviewedAnswers.values()]
        .filter(
          (r) =>
            (!filter.unitId || filter.unitId === "all" || r.unitId === filter.unitId) &&
            (!filter.status || filter.status === "all" || r.status === filter.status),
        )
        .map((r) => structuredClone(r));
    },

    async upsertReviewedAnswerDraft(entry) {
      const existing = await this.findReviewedAnswerByQuestionId(entry.questionId);
      if (existing && existing.status === "approved") {
        return existing;
      }
      const nowIso = new Date().toISOString();
      const row = {
        id: existing?.id ?? randomUUID(),
        questionId: entry.questionId,
        questionHash: entry.questionHash ?? hashQuestionText(entry.questionText),
        questionText: entry.questionText,
        unitId: entry.unitId,
        mode: entry.mode ?? "exam_answer",
        status: entry.status ?? "draft",
        answerMarkdown: entry.answerMarkdown,
        sources: entry.sources ?? [],
        reasoningCheck: entry.reasoningCheck ?? "not_run",
        gaps: entry.gaps ?? [],
        modelUsed: entry.modelUsed ?? "grounded-retrieval-v1",
        draftedAt: nowIso,
        reviewerNote: existing?.reviewerNote ?? null,
        correctedAnswerMarkdown: existing?.correctedAnswerMarkdown ?? null,
        approvedBy: null,
        approvedAt: null,
        updatedAt: nowIso,
      };
      reviewedAnswers.set(row.id, row);
      return structuredClone(row);
    },

    async approveReviewedAnswer({ id, approvedBy }) {
      const row = reviewedAnswers.get(id);
      if (!row) return null;
      row.status = "approved";
      row.approvedBy = approvedBy;
      row.approvedAt = new Date().toISOString();
      row.approvalBatchId = null;
      row.updatedAt = row.approvedAt;
      return structuredClone(row);
    },

    async flagReviewedAnswerNeedsFix({ id, reviewerNote, doctrineTopic, createdBy }) {
      const row = reviewedAnswers.get(id);
      if (!row) return null;
      row.status = "needs_fix";
      row.reviewerNote = reviewerNote;
      row.approvedBy = null;
      row.approvedAt = null;
      row.updatedAt = new Date().toISOString();
      corpusSuggestions.unshift({
        id: randomUUID(),
        questionId: row.questionId,
        unitId: row.unitId,
        doctrineTopic: doctrineTopic ?? null,
        note: reviewerNote,
        createdBy: createdBy ?? null,
        createdAt: row.updatedAt,
      });
      return structuredClone(row);
    },

    async updateReviewedAnswerRedraft(input) {
      const row = reviewedAnswers.get(input.id);
      if (!row) return null;
      row.status = "draft";
      row.answerMarkdown = input.answerMarkdown;
      row.sources = input.sources ?? [];
      row.reasoningCheck = input.reasoningCheck ?? "not_run";
      row.gaps = input.gaps ?? [];
      row.modelUsed = input.modelUsed;
      row.draftedAt = new Date().toISOString();
      row.approvedBy = null;
      row.approvedAt = null;
      row.updatedAt = row.draftedAt;
      return structuredClone(row);
    },

    async countBulkApprovable({ unitId, status }) {
      let n = 0;
      for (const row of reviewedAnswers.values()) {
        if (unitId && unitId !== "all" && row.unitId !== unitId) continue;
        if (status && status !== "all" && row.status !== status) continue;
        if ((!status || status === "all") && row.status === "approved") continue;
        n += 1;
      }
      return n;
    },

    async revertLastBulkApproval() {
      const batched = [...reviewedAnswers.values()]
        .filter((r) => r.status === "approved" && r.approvalBatchId)
        .sort((a, b) => String(b.approvedAt).localeCompare(String(a.approvedAt)));
      const batchId = batched[0]?.approvalBatchId ?? null;
      if (!batchId) return { revertedCount: 0, batchId: null };
      let revertedCount = 0;
      for (const row of reviewedAnswers.values()) {
        if (row.approvalBatchId !== batchId || row.status !== "approved") continue;
        row.status = "draft";
        row.approvedBy = null;
        row.approvedAt = null;
        row.approvalBatchId = null;
        revertedCount += 1;
      }
      return { revertedCount, batchId };
    },

    async bulkApproveReviewedAnswers({ unitId, status, approvedBy, batchId = null }) {
      let count = 0;
      const nowIso = new Date().toISOString();
      for (const row of reviewedAnswers.values()) {
        if (unitId && unitId !== "all" && row.unitId !== unitId) continue;
        if (status && status !== "all" && row.status !== status) continue;
        if ((!status || status === "all") && row.status === "approved") continue;
        row.status = "approved";
        row.approvedBy = approvedBy;
        row.approvedAt = nowIso;
        row.approvalBatchId = batchId;
        row.updatedAt = nowIso;
        count += 1;
      }
      return count;
    },

    async listCorpusSuggestions() {
      return structuredClone(corpusSuggestions);
    },

    _evalRecords: evalRecords,
    _corpusGaps: corpusGaps,
    _reviewedAnswers: reviewedAnswers,
    _corpusSuggestions: corpusSuggestions,
    _mootSessions: mootSessions,
  };
}
