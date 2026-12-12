import { randomUUID } from "node:crypto";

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
          const prevUser = [...c.messages.slice(0, idx)]
            .reverse()
            .find((m) => m.role === "user");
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

    _evalRecords: evalRecords,
    _corpusGaps: corpusGaps,
  };
}
