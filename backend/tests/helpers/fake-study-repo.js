import { randomUUID } from "node:crypto";

/**
 * In-memory Student Study repository for Vitest/Supertest tests.
 * Shares `users` array from `createFakeRepos`.
 *
 * @param {{ users: any[], seed?: Record<string, any> }} state
 */
export function createFakeStudyRepo({ users, briefEndorsements, seed = {} }) {
  const units = structuredClone(seed.studyUnits ?? []);
  const sources = structuredClone(seed.legalSources ?? []);
  const briefs = structuredClone(seed.caseBriefs ?? []);
  const endorsements = briefEndorsements ?? new Map(Object.entries(seed.briefEndorsements ?? {}));
  const graphNodes = structuredClone(seed.graphNodes ?? []);
  const graphEdges = structuredClone(seed.graphEdges ?? []);
  const topics = structuredClone(seed.studyTopics ?? []);
  const quizQuestions = structuredClone(seed.quizQuestions ?? []);
  const pastPapers = structuredClone(seed.pastPapers ?? []);

  const bookmarks = new Map();
  const offlineSources = new Map();
  const notes = [];
  const offlinePacks = new Map();
  const studiedBriefs = new Map();
  const flashcards = [];
  /** @type {Map<string, { kind: string, id: string, model: string, dimensions: number, contentHash: string, vector: Float32Array }>} */
  const embeddingRows = new Map();
  const quizAttempts = [];
  const iracAttempts = [];
  const activityDays = new Map();
  const groups = new Map();

  const userMapSet = (map, uid) => {
    if (!map.has(uid)) map.set(uid, new Set());
    return map.get(uid);
  };

  const userName = (uid) => {
    const u = users.find((x) => x.id === uid);
    return u?.fullName ?? u?.email ?? "Member";
  };

  function hydrateGroup(g, viewerId) {
    const refId = (uid) => (uid === viewerId ? "me" : uid);
    return {
      id: g.id,
      name: g.name,
      unitId: g.unitId,
      inviteCode: g.inviteCode,
      members: g.members.map((m) => ({
        id: refId(m.userId),
        name: userName(m.userId),
        role: m.role,
      })),
      reading: g.reading.map((r) => ({
        id: r.id,
        title: r.title,
        doneBy: r.doneBy.map(refId),
      })),
      sharedBriefIds: [...new Set(g.notes.map((n) => n.briefId).filter(Boolean))],
      notes: g.notes.map((n) => ({
        id: n.id,
        author: n.authorName,
        text: n.text,
        ...(n.briefId ? { briefId: n.briefId } : {}),
      })),
      messages: g.messages.map((m) => ({
        id: m.id,
        author: m.authorName,
        text: m.text,
        createdAt: m.createdAt,
        ...(m.sourceId ? { sourceId: m.sourceId } : {}),
      })),
      deck: g.deck.map((c) => ({
        id: c.id,
        authorId: refId(c.authorId),
        front: c.front,
        back: c.back,
        gotBy: c.gotBy.map(refId),
        missedBy: c.missedBy.map(refId),
      })),
      moots: g.moots.map((m) => ({
        id: m.id,
        problemId: m.problemId,
        title: m.title,
        issue: m.issue,
        seats: {
          ...(m.seats.appellant ? { appellant: refId(m.seats.appellant) } : {}),
          ...(m.seats.respondent ? { respondent: refId(m.seats.respondent) } : {}),
          ...(m.seats.bench ? { bench: refId(m.seats.bench) } : {}),
        },
        turns: m.turns.map((t) => ({
          ...t,
          authorId: refId(t.authorId),
        })),
        totalTurns: m.totalTurns,
        status: m.status,
        ...(m.verdict ? { verdict: structuredClone(m.verdict) } : {}),
      })),
    };
  }

  const withEndorsement = (src) => {
    const rev = endorsements.get(src.id);
    const base = {
      jurisdiction: src.jurisdiction ?? "KE",
      authorityWeight: src.authorityWeight ?? "binding_kenya",
      ...structuredClone(src),
    };
    return rev ? { ...base, reviewedBy: rev } : base;
  };

  return {
    async listUnits() {
      return structuredClone(units);
    },
    async findUnitById(unitId) {
      return structuredClone(units.find((u) => u.id === unitId) ?? null);
    },
    async listSources({ unitId } = {}) {
      return sources.filter((s) => !unitId || s.unitId === unitId).map(withEndorsement);
    },
    async listSourcesByIds(ids) {
      const set = new Set(ids);
      return sources.filter((s) => set.has(s.id)).map(withEndorsement);
    },
    async listBriefs({ unitId } = {}) {
      return briefs
        .filter((b) => !unitId || b.unitId === unitId)
        .map((b) => ({
          ...structuredClone(b),
          citedAuthorities: graphEdges.filter((e) => e.from === b.id).map((e) => e.to),
          citedBy: graphEdges.filter((e) => e.to === b.id).map((e) => e.from),
          ...(endorsements.get(b.id) ? { reviewedBy: endorsements.get(b.id) } : {}),
        }));
    },
    async findBriefById(id) {
      const all = await this.listBriefs();
      return all.find((b) => b.id === id) ?? null;
    },
    async findBriefsByIds(ids) {
      const set = new Set((ids ?? []).filter(Boolean));
      if (!set.size) return [];
      const all = await this.listBriefs();
      return all.filter((b) => set.has(b.id));
    },
    async upsertLegalSourceFromDocument(doc) {
      const url = String(doc.sourceUrl ?? "").toLowerCase();
      let jurisdiction = doc.jurisdiction ?? "KE";
      let authorityWeight = doc.authorityWeight ?? "binding_kenya";
      if (!doc.jurisdiction) {
        if (doc.type === "theory") {
          jurisdiction = "COMPARATIVE";
          authorityWeight = "doctrinal_theory";
        } else if (url.includes("bailii.org") || url.includes("legislation.gov.uk")) {
          jurisdiction = "UK";
          authorityWeight = "received_common_law";
        } else if (url.includes("austlii.edu.au")) {
          jurisdiction = "AU";
          authorityWeight = "persuasive_comparative";
        }
      }
      const next = {
        id: doc.id,
        title: doc.title,
        shortLabel: `${doc.title.slice(0, 60)}${doc.year ? `, ${doc.year}` : ""}`.slice(0, 80),
        unitId: doc.unitId,
        type: doc.type,
        citation: doc.citation,
        court: doc.courtOrBody ?? undefined,
        jurisdiction,
        authorityWeight,
        year: Number(doc.year ?? new Date().getFullYear()),
        paragraphRef: doc.courtOrBody ?? "Admin corpus",
        excerpt: `${doc.title} (${doc.citation}) — ${doc.courtOrBody ?? "Kenya"}${doc.licenceNote ? `. ${doc.licenceNote}` : ""}`,
        sourceUrl:
          doc.sourceUrl || `https://new.kenyalaw.org/search/?q=${encodeURIComponent(doc.title)}`,
        verified: true,
        reviewStatus: "verified",
        treatmentStatus: doc.treatment ?? "good_law",
        ...(doc.treatmentNote !== undefined && doc.treatmentNote !== null
          ? { treatmentNote: doc.treatmentNote }
          : {}),
        lastCheckedAt: doc.lastCheckedAt ?? new Date().toISOString().slice(0, 10),
      };
      const idx = sources.findIndex((s) => s.id === doc.id);
      if (idx >= 0) {
        if (doc.treatmentNote === undefined) delete next.treatmentNote;
        sources[idx] = { ...sources[idx], ...next, ...(doc.treatmentNote === undefined && sources[idx].treatmentNote ? { treatmentNote: sources[idx].treatmentNote } : {}) };
        if (doc.treatmentNote === null) delete sources[idx].treatmentNote;
      } else {
        sources.push(next);
      }
      return withEndorsement(sources.find((s) => s.id === doc.id));
    },
    async deleteLegalSourceFromDocument(docId) {
      const idx = sources.findIndex((s) => s.id === docId);
      if (idx !== -1) sources.splice(idx, 1);
    },
    async getCitationGraph(nodeId) {
      const center = graphNodes.find((n) => n.id === nodeId);
      if (!center) return null;
      const byId = new Map(graphNodes.map((n) => [n.id, n]));
      return {
        center: structuredClone(center),
        authorities: graphEdges
          .filter((e) => e.from === nodeId)
          .map((e) => ({ node: structuredClone(byId.get(e.to)), relation: e.relation }))
          .filter((x) => Boolean(x.node)),
        citedBy: graphEdges
          .filter((e) => e.to === nodeId)
          .map((e) => ({ node: structuredClone(byId.get(e.from)), relation: e.relation }))
          .filter((x) => Boolean(x.node)),
        allNodes: graphNodes.map((n) => ({ id: n.id, label: n.label })),
      };
    },
    async resolveTargetLabel(id) {
      return (
        sources.find((s) => s.id === id)?.title ?? graphNodes.find((n) => n.id === id)?.label ?? id
      );
    },
    async markBriefStudied(userId, briefId) {
      userMapSet(studiedBriefs, userId).add(briefId);
      await this.touchActivity(userId);
    },
    async getSavedLibrary(userId) {
      const bmIds = [...userMapSet(bookmarks, userId)];
      const bmSources = await this.listSourcesByIds(bmIds);
      const packMap = offlinePacks.get(userId);
      return {
        notes: structuredClone(notes.filter((n) => n.userId === userId)).map(
          ({ userId: _u, ...rest }) => rest,
        ),
        bookmarks: bmSources,
        offlineSources: [...userMapSet(offlineSources, userId)],
        packs: packMap ? structuredClone([...packMap.values()]) : [],
      };
    },
    async toggleBookmark(userId, sourceId) {
      const set = userMapSet(bookmarks, userId);
      if (set.has(sourceId)) set.delete(sourceId);
      else set.add(sourceId);
      return [...set];
    },
    async toggleOfflineSource(userId, sourceId) {
      const set = userMapSet(offlineSources, userId);
      if (set.has(sourceId)) set.delete(sourceId);
      else set.add(sourceId);
      return [...set];
    },
    async addNote(note) {
      const row = { ...note, createdAt: note.createdAt.toISOString() };
      notes.unshift(row);
      const { userId: _u, ...dto } = row;
      return structuredClone(dto);
    },
    async deleteNote(userId, noteId) {
      const idx = notes.findIndex((n) => n.id === noteId && n.userId === userId);
      if (idx !== -1) notes.splice(idx, 1);
    },
    async upsertOfflinePack(pack) {
      if (!offlinePacks.has(pack.userId)) offlinePacks.set(pack.userId, new Map());
      const dto = {
        unitId: pack.unitId,
        name: pack.name,
        briefCount: pack.briefCount,
        sizeKb: pack.sizeKb,
        savedAt: pack.savedAt.toISOString(),
      };
      offlinePacks.get(pack.userId).set(pack.unitId, dto);
      return structuredClone(dto);
    },
    async removeOfflinePack(userId, unitId) {
      offlinePacks.get(userId)?.delete(unitId);
    },
    async listQuizQuestions(unitId = "all") {
      return quizQuestions
        .filter((q) => unitId === "all" || q.unitId === unitId)
        .map(({ key: _k, ...rest }) => structuredClone(rest));
    },
    async findQuizQuestionWithKey(questionId) {
      const q = quizQuestions.find((x) => x.id === questionId);
      if (!q) return null;
      return {
        id: q.id,
        unitId: q.unitId,
        type: q.type,
        sourceId: q.sourceId,
        prompt: q.prompt,
        correctOption: q.key.correct,
        keyPoints: q.key.keyPoints ?? [],
        explanation: q.key.explanation,
        expected: q.key.expected,
      };
    },
    async recordQuizAttempt(entry) {
      quizAttempts.push(entry);
      await this.touchActivity(entry.userId);
    },
    async listPastPapers() {
      return pastPapers.map(({ key: _k, ...rest }) => structuredClone(rest));
    },
    async findPastPaperKey(paperId) {
      const p = pastPapers.find((x) => x.id === paperId);
      if (!p) return null;
      return { id: p.id, unitId: p.unitId, authorities: p.key.authorities, outline: p.key.outline };
    },
    async listEmbeddings({ model }) {
      return [...embeddingRows.values()]
        .filter((r) => r.model === model)
        .map((r) => ({ kind: r.kind, id: r.id, contentHash: r.contentHash, vector: r.vector }));
    },
    async listEmbeddingHashes({ model }) {
      return new Map(
        [...embeddingRows.values()]
          .filter((r) => r.model === model)
          .map((r) => [`${r.kind}:${r.id}`, r.contentHash]),
      );
    },
    async upsertEmbeddings(items) {
      for (const it of items) embeddingRows.set(`${it.kind}:${it.id}:${it.model}`, { ...it });
    },
    async pruneEmbeddings({ model, validKeys }) {
      let removed = 0;
      for (const [key, row] of [...embeddingRows]) {
        if (row.model === model && !validKeys.has(`${row.kind}:${row.id}`)) {
          embeddingRows.delete(key);
          removed += 1;
        }
      }
      return removed;
    },
    async listTopics() {
      return structuredClone(topics);
    },
    async findTopicById(topicId) {
      return structuredClone(topics.find((t) => t.id === topicId) ?? null);
    },
    async listFlashcards(userId) {
      return flashcards
        .filter((c) => c.userId === userId)
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
        .map(({ userId: _u, ...rest }) => structuredClone(rest));
    },
    async findFlashcard(userId, cardId) {
      const c = flashcards.find((x) => x.userId === userId && x.id === cardId);
      if (!c) return null;
      const { userId: _u, ...rest } = c;
      return structuredClone(rest);
    },
    async countFlashcards(userId) {
      return flashcards.filter((c) => c.userId === userId).length;
    },
    async insertFlashcard(userId, card) {
      if (!flashcards.some((x) => x.userId === userId && x.id === card.id)) {
        flashcards.push({
          easeFactor: 2.5,
          repetitions: 0,
          lapses: 0,
          createdAt: new Date().toISOString(),
          ...structuredClone(card),
          pinned: Boolean(card.pinned || card.custom) || undefined,
          userId,
        });
      }
      return this.findFlashcard(userId, card.id);
    },
    async updateFlashcardContent(userId, cardId, c) {
      const card = flashcards.find((x) => x.userId === userId && x.id === cardId);
      if (!card) return;
      card.unitId = c.unitId;
      card.front = c.front;
      card.back = structuredClone(c.back);
      card.contentHash = c.contentHash;
    },
    async pinFlashcard(userId, cardId) {
      const card = flashcards.find((x) => x.userId === userId && x.id === cardId);
      if (card) card.pinned = true;
    },
    async deleteFlashcards(userId, ids) {
      for (let i = flashcards.length - 1; i >= 0; i -= 1) {
        if (flashcards[i].userId === userId && ids.includes(flashcards[i].id))
          flashcards.splice(i, 1);
      }
    },
    async updateFlashcardSchedule(userId, cardId, schedule) {
      const c = flashcards.find((x) => x.userId === userId && x.id === cardId);
      if (!c) return null;
      c.intervalDays = schedule.intervalDays;
      c.dueAt = schedule.dueAt.toISOString();
      c.easeFactor = schedule.easeFactor ?? 2.5;
      c.repetitions = schedule.repetitions ?? 0;
      c.lapses = schedule.lapses ?? 0;
      const at = (schedule.reviewedAt ?? new Date()).toISOString();
      c.lastReviewedAt = at;
      c.firstReviewedAt ??= at;
      await this.touchActivity(userId);
      return this.findFlashcard(userId, cardId);
    },
    async touchActivity(userId) {
      userMapSet(activityDays, userId).add(new Date().toISOString().slice(0, 10));
    },
    async saveIracAttempt(entry) {
      const record = {
        id: entry.id,
        userId: entry.userId,
        ...(entry.paperId ? { paperId: entry.paperId } : {}),
        unitId: entry.unitId,
        questionText: entry.questionText,
        answerText: entry.answerText,
        band: entry.band,
        score: entry.score,
        outOf: entry.outOf,
        review: structuredClone(entry.review),
        createdAt: new Date().toISOString(),
      };
      iracAttempts.unshift(record);
      const { userId: _uid, ...dto } = record;
      return structuredClone(dto);
    },
    async listIracAttempts(userId) {
      return iracAttempts
        .filter((a) => a.userId === userId)
        .slice(0, 50)
        .map(({ userId: _uid, ...dto }) => structuredClone(dto));
    },
    async deleteIracAttempt(userId, attemptId) {
      const idx = iracAttempts.findIndex((a) => a.id === attemptId && a.userId === userId);
      if (idx < 0) return false;
      iracAttempts.splice(idx, 1);
      return true;
    },
    async getProgressStats(userId) {
      const now = Date.now();
      return {
        casesStudied: studiedBriefs.get(userId)?.size ?? 0,
        studiedBriefIds: [...(studiedBriefs.get(userId) ?? [])],
        attempts: quizAttempts.filter((a) => a.userId === userId),
        dueFlashcards: flashcards.filter(
          (c) =>
            c.userId === userId &&
            Date.parse(c.dueAt) <= now &&
            (c.lastReviewedAt || c.intervalDays > 0 || c.pinned),
        ).length,
        activityDates: [...(activityDays.get(userId) ?? [])].sort().reverse(),
      };
    },
    async listGroupsForUser(userId) {
      return [...groups.values()]
        .filter((g) => g.members.some((m) => m.userId === userId))
        .map((g) => hydrateGroup(g, userId));
    },
    async findGroupForMember(groupId, userId) {
      const g = groups.get(groupId);
      if (!g) return { exists: false, isMember: false, group: null };
      if (!g.members.some((m) => m.userId === userId)) {
        return { exists: true, isMember: false, group: null };
      }
      return { exists: true, isMember: true, group: hydrateGroup(g, userId) };
    },
    async createGroup(input) {
      const g = {
        id: input.id,
        name: input.name,
        unitId: input.unitId,
        inviteCode: input.inviteCode,
        members: [{ userId: input.ownerId, role: "owner" }],
        reading: [],
        notes: [],
        messages: [],
        deck: [],
        moots: [],
      };
      groups.set(g.id, g);
      return hydrateGroup(g, input.ownerId);
    },
    async joinGroupByCode(inviteCode, userId) {
      const g = [...groups.values()].find((x) => x.inviteCode === inviteCode);
      if (!g) return null;
      if (!g.members.some((m) => m.userId === userId)) {
        g.members.push({ userId, role: "member" });
      }
      return hydrateGroup(g, userId);
    },
    async leaveGroup(groupId, userId) {
      const g = groups.get(groupId);
      if (!g) return;
      g.members = g.members.filter((m) => m.userId !== userId);
      for (const m of g.moots) {
        if (m.status === "setup") {
          if (m.seats.appellant === userId) delete m.seats.appellant;
          if (m.seats.respondent === userId) delete m.seats.respondent;
          if (m.seats.bench === userId) delete m.seats.bench;
        }
      }
      if (!g.members.length) groups.delete(groupId);
    },
    async deleteGroup(groupId) {
      groups.delete(groupId);
    },
    async transferGroupOwnership(groupId, fromUserId, toUserId) {
      const g = groups.get(groupId);
      if (!g) return;
      for (const m of g.members) {
        if (m.userId === fromUserId) m.role = "member";
        if (m.userId === toUserId) m.role = "owner";
      }
    },
    async toggleGroupReading(groupId, readingId, userId) {
      const g = groups.get(groupId);
      const r = g?.reading.find((x) => x.id === readingId);
      if (!r) return null;
      r.doneBy = r.doneBy.includes(userId)
        ? r.doneBy.filter((x) => x !== userId)
        : [...r.doneBy, userId];
      return hydrateGroup(g, userId);
    },
    async addGroupReading(groupId, title, userId) {
      const g = groups.get(groupId);
      g.reading.push({ id: randomUUID(), title, doneBy: [] });
      return hydrateGroup(g, userId);
    },
    async addGroupNote(input) {
      const g = groups.get(input.groupId);
      g.notes.unshift({
        id: randomUUID(),
        authorName: input.authorName,
        text: input.text,
        ...(input.briefId ? { briefId: input.briefId } : {}),
      });
      return hydrateGroup(g, input.authorId);
    },
    async postGroupMessage(input) {
      const g = groups.get(input.groupId);
      g.messages.push({
        id: randomUUID(),
        authorName: input.authorName,
        text: input.text,
        createdAt: new Date().toISOString(),
        ...(input.sourceId ? { sourceId: input.sourceId } : {}),
      });
      return hydrateGroup(g, input.authorId);
    },
    async addGroupCard(input) {
      const g = groups.get(input.groupId);
      g.deck.unshift({
        id: randomUUID(),
        authorId: input.authorId,
        front: input.front,
        back: input.back,
        gotBy: [],
        missedBy: [],
      });
      return hydrateGroup(g, input.authorId);
    },
    async reviewGroupCard(input) {
      const g = groups.get(input.groupId);
      const c = g?.deck.find((x) => x.id === input.cardId);
      if (!c) return null;
      c.gotBy = c.gotBy.filter((x) => x !== input.userId);
      c.missedBy = c.missedBy.filter((x) => x !== input.userId);
      (input.correct ? c.gotBy : c.missedBy).push(input.userId);
      return hydrateGroup(g, input.userId);
    },
    async startGroupMoot(input) {
      const g = groups.get(input.groupId);
      g.moots.unshift({
        id: randomUUID(),
        problemId: input.problemId,
        title: input.title,
        issue: input.issue,
        seats: {},
        turns: [],
        totalTurns: 4,
        status: "setup",
      });
      return hydrateGroup(g, input.userId);
    },
    async findGroupMootRow(groupId, mootId) {
      const g = groups.get(groupId);
      const m = g?.moots.find((x) => x.id === mootId);
      if (!m) return null;
      return {
        row: {
          id: m.id,
          problem_id: m.problemId,
          seat_appellant: m.seats.appellant ?? null,
          seat_respondent: m.seats.respondent ?? null,
          seat_bench: m.seats.bench ?? null,
          total_turns: m.totalTurns,
          status: m.status,
        },
        turns: m.turns,
      };
    },
    async isGroupMember(groupId, memberId) {
      const g = groups.get(groupId);
      return Boolean(g?.members.some((m) => m.userId === memberId));
    },
    async setGroupMootSeat(groupId, mootId, seat, targetUserId, viewerId) {
      const g = groups.get(groupId);
      const m = g.moots.find((x) => x.id === mootId);
      if (targetUserId) m.seats[seat] = targetUserId;
      else delete m.seats[seat];
      return hydrateGroup(g, viewerId);
    },
    async beginGroupMoot(groupId, mootId, viewerId) {
      const g = groups.get(groupId);
      const m = g.moots.find((x) => x.id === mootId);
      m.status = "active";
      return hydrateGroup(g, viewerId);
    },
    async closeGroupMoot(groupId, mootId, viewerId) {
      const g = groups.get(groupId);
      const m = g.moots.find((x) => x.id === mootId);
      m.status = "closed";
      return hydrateGroup(g, viewerId);
    },
    async addGroupMootTurn(input) {
      const g = groups.get(input.groupId);
      const m = g.moots.find((x) => x.id === input.mootId);
      m.turns.push({
        n: input.turnNumber,
        side: input.side,
        authorId: input.authorId,
        text: input.body,
        benchQuestion: input.benchQuestion,
        ...(input.demoDraft ? { demoDraft: true } : {}),
      });
      m.status = input.nextStatus;
      return hydrateGroup(g, input.viewerId);
    },
    async saveGroupMootVerdict(input) {
      const g = groups.get(input.groupId);
      const m = g.moots.find((x) => x.id === input.mootId);
      m.status = "complete";
      m.verdict = {
        appellantScore: input.appellantScore,
        respondentScore: input.respondentScore,
        comment: input.comment,
        winner: input.winner,
        ...(input.demoDraft ? { demoDraft: true } : {}),
      };
      return hydrateGroup(g, input.viewerId);
    },
    _tables: {
      quizAttempts,
      iracAttempts,
      activityDays,
      groups,
    },
  };
}
