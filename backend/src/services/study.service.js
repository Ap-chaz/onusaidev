import { randomBytes, randomUUID } from "node:crypto";

import { badRequest, forbidden, notFound } from "../utils/app-error.js";

const DAY_MS = 86_400_000;
const RATING_INTERVAL = Object.freeze({ again: 0, hard: 2, good: 4, easy: 7 });

/** @param {string} s */
const resolveTokens = (s) => s.replace(/\{\{([\w-]+)\}\}/g, (_m, id) => id);
/** @param {string} s */
const firstSentence = (s) => {
  const t = resolveTokens(s);
  return /^.*?[a-z)]\.(?=\s+[A-Z]|\s*$)/.exec(t)?.[0] ?? t;
};
/** @param {string} s */
const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);

function generateInviteCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(4);
  let code = "";
  for (let i = 0; i < 4; i += 1) {
    code += chars[bytes[i] % chars.length];
  }
  return `ONUS-${code}`;
}

/** @param {string[]} datesDesc */
function computeStreakDays(datesDesc, todayDate, yesterdayDate) {
  if (!datesDesc.length) return 0;
  const set = new Set(datesDesc);
  let cursorStr = set.has(todayDate) ? todayDate : set.has(yesterdayDate) ? yesterdayDate : null;
  if (!cursorStr) return 0;
  let streak = 0;
  let cursorMs = Date.parse(`${cursorStr}T00:00:00Z`);
  while (set.has(new Date(cursorMs).toISOString().slice(0, 10))) {
    streak += 1;
    cursorMs -= DAY_MS;
  }
  return streak;
}

/**
 * Student Study Modules business rules: reference curriculum, per-user notes/bookmarks/
 * offline packs, spaced-repetition flashcards, deterministic quiz & IRAC marking,
 * and collaborative study groups.
 *
 * @param {{
 *   repos: ReturnType<typeof import("../repositories/index.js").createRepositories>,
 *   now?: () => Date
 * }} deps
 */
export function createStudyService({ repos, now = () => new Date() }) {
  const studyRepo = repos.study;

  /** @param {string} userId */
  async function ensureStarterFlashcards(userId) {
    const count = await studyRepo.countFlashcards(userId);
    if (count > 0) return;
    const sources = await studyRepo.listSources();
    const t0 = now().getTime();
    for (let i = 0; i < sources.length; i += 1) {
      const s = sources[i];
      await studyRepo.insertFlashcard(userId, {
        id: `card-${s.id}`,
        unitId: s.unitId ?? "contract",
        front: s.type === "case" ? s.title : (s.principle ?? s.title),
        back: {
          ratio: s.ratio ?? s.excerpt,
          ...(s.section ? { section: s.section } : {}),
          citation: `${s.title}, ${s.citation}`,
        },
        sourceId: s.id,
        custom: false,
        dueAt: new Date(t0 + (i < 8 ? -1 : i - 6) * DAY_MS).toISOString(),
        intervalDays: 0,
      });
    }
  }

  /** @param {string} groupId @param {string} userId */
  async function requireGroupMember(groupId, userId) {
    const { exists, isMember, group } = await studyRepo.findGroupForMember(groupId, userId);
    if (!exists) throw notFound("Study group not found.");
    if (!isMember) throw forbidden("You are not a member of this study group.");
    return group;
  }

  return {
    listUnits() {
      return studyRepo.listUnits();
    },

    listBriefs() {
      return studyRepo.listBriefs();
    },

    /** @param {string} id */
    async getBrief(id) {
      const brief = await studyRepo.findBriefById(id);
      if (!brief) throw notFound("Case brief not found.");
      return brief;
    },

    /** @param {string} nodeId */
    async getCitationGraph(nodeId) {
      const graph = await studyRepo.getCitationGraph(nodeId);
      if (!graph) throw notFound("This authority is not in the citation graph.");
      return graph;
    },

    /** @param {string} userId @param {string} briefId */
    async markBriefStudied(userId, briefId) {
      const brief = await studyRepo.findBriefById(briefId);
      if (!brief) throw notFound("Case brief not found.");
      await studyRepo.markBriefStudied(userId, briefId);
    },

    async listMootProblems() {
      const topics = await studyRepo.listTopics();
      return topics.map((t) => ({
        id: t.id,
        title: t.title,
        unitId: t.unitId,
        issue: t.issue,
        rounds: Math.max(2, Math.min(3, (t.bench ?? []).length)),
      }));
    },

    // ---- Saved Library, Bookmarks, Notes & Offline Packs --------------------------------------

    /** @param {string} userId */
    getSavedLibrary(userId) {
      return studyRepo.getSavedLibrary(userId);
    },

    /** @param {string} userId @param {string} sourceId */
    toggleBookmark(userId, sourceId) {
      return studyRepo.toggleBookmark(userId, sourceId);
    },

    /** @param {string} userId @param {string} sourceId */
    toggleOfflineSource(userId, sourceId) {
      return studyRepo.toggleOfflineSource(userId, sourceId);
    },

    /** @param {string} userId @param {string} targetId @param {string} body */
    async addNote(userId, targetId, body) {
      const clean = body.trim();
      if (!clean) throw badRequest("Write something before saving the note.");
      const targetLabel = await studyRepo.resolveTargetLabel(targetId);
      return studyRepo.addNote({
        id: randomUUID(),
        userId,
        targetId,
        targetLabel,
        body: clean,
        createdAt: now(),
      });
    },

    /** @param {string} userId @param {string} noteId */
    deleteNote(userId, noteId) {
      return studyRepo.deleteNote(userId, noteId);
    },

    /** @param {string} userId @param {string} unitId */
    async downloadOfflinePack(userId, unitId) {
      const unit = await studyRepo.findUnitById(unitId);
      if (!unit) throw notFound("Unit not found.");
      const [briefs, sources] = await Promise.all([
        studyRepo.listBriefs({ unitId }),
        studyRepo.listSources({ unitId }),
      ]);
      const payloadSize = JSON.stringify({ unit, briefs, sources }).length;
      const sizeKb = Math.max(1, Math.round((payloadSize / 1024) * 10) / 10);
      return studyRepo.upsertOfflinePack({
        userId,
        unitId,
        name: unit.name,
        briefCount: briefs.length,
        sizeKb,
        savedAt: now(),
      });
    },

    /** @param {string} userId @param {string} unitId */
    removeOfflinePack(userId, unitId) {
      return studyRepo.removeOfflinePack(userId, unitId);
    },

    // ---- Practice Lab: Quizzes, Past Papers & Deterministic IRAC ------------------------------

    /** @param {string} unitId */
    getQuiz(unitId = "all") {
      return studyRepo.listQuizQuestions(unitId);
    },

    /** @param {string} userId @param {{ questionId: string, optionId?: string, answerText?: string }} input */
    async submitQuiz(userId, input) {
      const q = await studyRepo.findQuizQuestionWithKey(input.questionId);
      if (!q) throw notFound("Question not found.");

      let correct = false;
      if (q.type === "mcq") {
        correct = input.optionId === q.correctOption;
      } else {
        const text = (input.answerText ?? "").toLowerCase();
        const points = q.keyPoints ?? [];
        correct =
          points.length > 0 &&
          points.filter((p) => text.includes(String(p).toLowerCase())).length >=
            Math.ceil(points.length / 2) &&
          text.length > 10;
      }

      await studyRepo.recordQuizAttempt({
        userId,
        questionId: q.id,
        unitId: q.unitId,
        correct,
      });

      const [source] = await studyRepo.listSourcesByIds([q.sourceId]);
      return {
        questionId: q.id,
        correct,
        explanation: q.explanation,
        expected: q.expected,
        source,
      };
    },

    getPastPapers() {
      return studyRepo.listPastPapers();
    },

    /** @param {string} userId @param {{ paperId?: string, questionText: string, unitId: string, answer: string }} input */
    async reviewIrac(userId, input) {
      const text = input.answer.toLowerCase();
      if (text.trim().length < 40) {
        throw badRequest("Write at least a few sentences before asking for marking.");
      }

      const [paperKey, topics, allSources] = await Promise.all([
        input.paperId ? studyRepo.findPastPaperKey(input.paperId) : Promise.resolve(null),
        studyRepo.listTopics(),
        studyRepo.listSources(),
      ]);

      const sourceMap = new Map(allSources.map((s) => [s.id, s]));
      const queryText = `${input.questionText} ${input.answer}`.toLowerCase();
      const matchingTopic =
        topics.find(
          (t) =>
            t.unitId === (paperKey?.unitId ?? input.unitId) &&
            t.title
              .toLowerCase()
              .split(/\s+/)
              .some((w) => w.length >= 4 && queryText.includes(w)),
        ) ?? topics.find((t) => t.unitId === (paperKey?.unitId ?? input.unitId));

      const authorities =
        paperKey?.authorities ??
        (matchingTopic?.sourceIds ?? []).map((id) => ({
          sourceId: id,
          terms: [(sourceMap.get(id)?.shortLabel ?? id).toLowerCase().split(" ")[0] ?? id],
        }));

      const has = (re) => re.test(text);
      const matched = authorities.filter((a) =>
        (a.terms ?? []).some((term) => text.includes(String(term).toLowerCase())),
      );
      const missed = authorities.filter((a) => !matched.includes(a));
      const lenBonus = Math.min(1, text.length / 700);

      const comp = (key, label, max, ok, good, bad) => {
        const score = Math.round(max * Math.min(1, ok));
        return {
          key,
          label,
          max,
          score,
          met: score >= max * 0.6,
          feedback: score >= max * 0.6 ? good : bad,
        };
      };

      const issue = comp(
        "issue",
        "Issue",
        5,
        (has(/\b(issue|whether|question is)\b/) ? 0.8 : 0.2) + 0.2 * lenBonus,
        "You framed the question the problem raises.",
        "State the legal issue explicitly, for example 'The issue is whether…'.",
      );
      const ruleRatio = authorities.length ? matched.length / authorities.length : 0.4;
      const rule = comp(
        "rule",
        "Rule",
        8,
        ruleRatio * 0.85 + (has(/\b(section|article|act|held|rule)\b/) ? 0.15 : 0),
        "You stated the governing rule and referred to authority.",
        "State the rule from statute and case law with the authority named.",
      );
      const application = comp(
        "application",
        "Application",
        8,
        (has(/\b(in the present case|here|on these facts|applying|in this case|the facts)\b/)
          ? 0.6
          : 0.15) +
          0.4 * lenBonus,
        "You connected the rule to the facts of the problem.",
        "Apply the rule to the specific facts rather than restating the law.",
      );
      const conclusion = comp(
        "conclusion",
        "Conclusion",
        4,
        has(/\b(therefore|in conclusion|accordingly|thus|i advise|likely)\b/) ? 1 : 0.2,
        "You reached a clear conclusion.",
        "End with a clear conclusion that follows from your application.",
      );

      const components = [issue, rule, application, conclusion];
      const score = components.reduce((n, c) => n + c.score, 0);
      const outOf = components.reduce((n, c) => n + c.max, 0);
      const pct = score / outOf;
      const band =
        pct >= 0.8
          ? "A — Distinction"
          : pct >= 0.65
            ? "B — Merit"
            : pct >= 0.5
              ? "C — Pass"
              : "D — Needs work";

      await studyRepo.touchActivity(userId);

      return {
        band,
        score,
        outOf,
        components,
        missedAuthorities: missed
          .map((m) => sourceMap.get(m.sourceId))
          .filter(Boolean),
        modelOutline:
          paperKey?.outline ??
          (matchingTopic?.application
            ? matchingTopic.application
                .split(". ")
                .map((x) => x.trim())
                .filter(Boolean)
            : [
                "Identify the issue.",
                "State the rule with authority.",
                "Apply it to the facts.",
                "Conclude.",
              ]),
      };
    },

    // ---- Flashcards & Revision Progress -------------------------------------------------------

    /** @param {string} userId */
    async getFlashcards(userId) {
      await ensureStarterFlashcards(userId);
      return studyRepo.listFlashcards(userId);
    },

    /** @param {string} userId @param {string} cardId @param {"again"|"hard"|"good"|"easy"} rating */
    async rateFlashcard(userId, cardId, rating) {
      await ensureStarterFlashcards(userId);
      const existing = await studyRepo.findFlashcard(userId, cardId);
      if (!existing) throw notFound("Flashcard not found.");
      const days = RATING_INTERVAL[rating];
      const dueAt = new Date(
        now().getTime() + (days === 0 ? 10 * 60_000 : days * DAY_MS),
      );
      return studyRepo.updateFlashcardSchedule(userId, cardId, {
        intervalDays: days,
        dueAt,
      });
    },

    /** @param {string} userId @param {{ unitId: string, front: string, ratio: string, section?: string, citation?: string }} input */
    async createFlashcard(userId, input) {
      await ensureStarterFlashcards(userId);
      return studyRepo.insertFlashcard(userId, {
        id: randomUUID(),
        unitId: input.unitId,
        front: input.front.trim(),
        back: {
          ratio: input.ratio.trim(),
          ...(input.section?.trim() ? { section: input.section.trim() } : {}),
          citation: input.citation?.trim() || "Your own note",
        },
        custom: true,
        dueAt: now().toISOString(),
        intervalDays: 0,
      });
    },

    /** @param {string} userId @param {{ messageId: string, sourceIds?: string[] }} input */
    async createFlashcardsFromAnswer(userId, input) {
      await ensureStarterFlashcards(userId);
      let ids = input.sourceIds ?? [];
      if (!ids.length && repos.ai) {
        const msg = await repos.ai.findMessageForUser(input.messageId, userId);
        ids = (msg?.message?.sources ?? []).map((s) => s.id).filter(Boolean);
      }
      if (!ids.length) {
        throw badRequest(
          "There are no verified sources in this answer to turn into flashcards.",
        );
      }
      const [sources, existingCards] = await Promise.all([
        studyRepo.listSourcesByIds(ids),
        studyRepo.listFlashcards(userId),
      ]);
      const existingSources = new Set(existingCards.map((c) => c.sourceId).filter(Boolean));
      let created = 0;
      for (const s of sources) {
        if (existingSources.has(s.id)) continue;
        await studyRepo.insertFlashcard(userId, {
          id: `card-${s.id}`,
          unitId: s.unitId ?? "contract",
          front: s.type === "case" ? s.title : (s.principle ?? s.title),
          back: {
            ratio: s.ratio ?? s.excerpt,
            ...(s.section ? { section: s.section } : {}),
            citation: `${s.title}, ${s.citation}`,
          },
          sourceId: s.id,
          custom: false,
          dueAt: now().toISOString(),
          intervalDays: 0,
        });
        created += 1;
      }
      return { created };
    },

    /** @param {string} userId @param {string} briefId */
    async createFlashcardsFromBrief(userId, briefId) {
      await ensureStarterFlashcards(userId);
      const brief = await studyRepo.findBriefById(briefId);
      if (!brief) throw notFound("Brief not found.");
      const cardId = `card-${briefId}`;
      const existing = await studyRepo.findFlashcard(userId, cardId);
      if (existing) return { created: 0 };
      const [src] = await studyRepo.listSourcesByIds([briefId]);
      await studyRepo.insertFlashcard(userId, {
        id: cardId,
        unitId: brief.unitId,
        front: brief.caseName,
        back: {
          ratio: brief.ratioDecidendi,
          ...(src?.section ? { section: src.section } : {}),
          citation: `${brief.caseName} ${brief.citation}`,
        },
        sourceId: briefId,
        custom: false,
        dueAt: now().toISOString(),
        intervalDays: 0,
      });
      return { created: 1 };
    },

    /** @param {string} userId */
    async getProgress(userId) {
      await ensureStarterFlashcards(userId);
      const [units, stats] = await Promise.all([
        studyRepo.listUnits(),
        studyRepo.getProgressStats(userId),
      ]);
      const currentMs = now().getTime();
      const today = new Date(currentMs).toISOString().slice(0, 10);
      const yesterday = new Date(currentMs - DAY_MS).toISOString().slice(0, 10);
      const streakDays = computeStreakDays(stats.activityDates, today, yesterday);
      const totalAttempts = stats.attempts.length;
      const correctAttempts = stats.attempts.filter((a) => a.correct).length;
      const quizAccuracy = totalAttempts ? Math.round((correctAttempts / totalAttempts) * 100) : 0;

      return {
        casesStudied: stats.casesStudied,
        quizAccuracy,
        streakDays,
        dueFlashcards: stats.dueFlashcards,
        units: units.map((u) => {
          const mine = stats.attempts.filter((a) => a.unitId === u.id);
          const acc = mine.length
            ? (mine.filter((a) => a.correct).length / mine.length) * 100
            : 50;
          const mastery = Math.round(mine.length ? 50 * 0.4 + acc * 0.6 : 50);
          return {
            unitId: u.id,
            name: u.name,
            mastery,
            weak: mastery < 55,
          };
        }),
      };
    },

    // ---- Collaborative Study Groups -----------------------------------------------------------

    /** @param {string} userId */
    getGroups(userId) {
      return studyRepo.listGroupsForUser(userId);
    },

    /** @param {string} userId @param {{ name: string, unitId: string }} input */
    createGroup(userId, input) {
      return studyRepo.createGroup({
        id: randomUUID(),
        name: input.name.trim(),
        unitId: input.unitId,
        inviteCode: generateInviteCode(),
        ownerId: userId,
      });
    },

    /** @param {string} userId @param {string} code */
    async joinGroup(userId, code) {
      const clean = code.trim().toUpperCase();
      const joined = await studyRepo.joinGroupByCode(clean, userId);
      if (!joined) throw notFound("No study group matches that invite code.");
      return joined;
    },

    /** @param {string} userId @param {string} groupId */
    async leaveGroup(userId, groupId) {
      const group = await requireGroupMember(groupId, userId);
      const mine = group.members.find((m) => m.id === "me");
      const others = group.members.filter((m) => m.id !== "me");
      if (mine?.role === "owner" && others.length > 0) {
        throw badRequest("Transfer ownership to another member before you leave the group.");
      }
      await studyRepo.leaveGroup(groupId, userId);
      if (others.length === 0) {
        await studyRepo.deleteGroup(groupId);
      }
    },

    /** @param {string} userId @param {string} groupId */
    async deleteGroup(userId, groupId) {
      const group = await requireGroupMember(groupId, userId);
      const mine = group.members.find((m) => m.id === "me");
      if (mine?.role !== "owner") {
        throw forbidden("Only the group owner can delete this group.");
      }
      await studyRepo.deleteGroup(groupId);
    },

    /** @param {string} userId @param {string} groupId @param {string} memberId */
    async transferGroupOwnership(userId, groupId, memberId) {
      const group = await requireGroupMember(groupId, userId);
      const mine = group.members.find((m) => m.id === "me");
      if (mine?.role !== "owner") {
        throw forbidden("Only the group owner can transfer ownership.");
      }
      if (!memberId || memberId === "me" || memberId === userId) {
        throw badRequest("Choose another member to become the owner.");
      }
      const target = group.members.find((m) => m.id === memberId);
      if (!target) throw badRequest("That person is not in this group.");
      await studyRepo.transferGroupOwnership(groupId, userId, memberId);
      return (await studyRepo.findGroupForMember(groupId, userId)).group;
    },

    /** @param {string} userId @param {string} groupId @param {string} itemId */
    async toggleGroupReading(userId, groupId, itemId) {
      await requireGroupMember(groupId, userId);
      return studyRepo.toggleGroupReading(groupId, itemId, userId);
    },

    /** @param {string} userId @param {string} groupId @param {string} title */
    async addGroupReading(userId, groupId, title) {
      await requireGroupMember(groupId, userId);
      return studyRepo.addGroupReading(groupId, title.trim(), userId);
    },

    /** @param {any} user @param {string} groupId @param {{ text: string, briefId?: string }} input */
    async addGroupNote(user, groupId, input) {
      await requireGroupMember(groupId, user.id);
      return studyRepo.addGroupNote({
        groupId,
        authorId: user.id,
        authorName: user.fullName || user.email,
        text: input.text.trim(),
        ...(input.briefId ? { briefId: input.briefId } : {}),
      });
    },

    /** @param {any} user @param {string} groupId @param {{ text?: string, sourceId?: string }} input */
    async postGroupMessage(user, groupId, input) {
      await requireGroupMember(groupId, user.id);
      return studyRepo.postGroupMessage({
        groupId,
        authorId: user.id,
        authorName: user.fullName || user.email,
        text: (input.text ?? "").trim(),
        ...(input.sourceId ? { sourceId: input.sourceId } : {}),
      });
    },

    /** @param {string} userId @param {string} groupId @param {{ front: string, back: string }} input */
    async addGroupCard(userId, groupId, input) {
      await requireGroupMember(groupId, userId);
      return studyRepo.addGroupCard({
        groupId,
        authorId: userId,
        front: input.front.trim(),
        back: input.back.trim(),
      });
    },

    /** @param {string} userId @param {string} groupId @param {string} cardId @param {boolean} correct */
    async reviewGroupCard(userId, groupId, cardId, correct) {
      await requireGroupMember(groupId, userId);
      const updated = await studyRepo.reviewGroupCard({
        groupId,
        cardId,
        userId,
        correct,
      });
      if (!updated) throw notFound("Card not found.");
      return updated;
    },

    /** @param {string} userId @param {string} groupId @param {string} problemId */
    async startGroupMoot(userId, groupId, problemId) {
      await requireGroupMember(groupId, userId);
      const topic = await studyRepo.findTopicById(problemId);
      if (!topic) throw notFound("Moot problem not found.");
      return studyRepo.startGroupMoot({
        groupId,
        problemId: topic.id,
        title: topic.title,
        issue: topic.issue,
        userId,
      });
    },

    /** @param {string} userId @param {string} groupId @param {string} mootId @param {{ seat: "appellant"|"respondent"|"bench", memberId: string }} input */
    async setGroupMootSeat(userId, groupId, mootId, input) {
      await requireGroupMember(groupId, userId);
      const mootData = await studyRepo.findGroupMootRow(groupId, mootId);
      if (!mootData) throw notFound("Group moot not found.");
      if (mootData.row.status !== "setup") {
        throw badRequest("Seats are locked once the moot has started.");
      }
      let targetUserId = null;
      if (input.memberId) {
        targetUserId = input.memberId === "me" ? userId : input.memberId;
        const ok = await studyRepo.isGroupMember(groupId, targetUserId);
        if (!ok) throw badRequest("That person is not in this group.");
      }
      return studyRepo.setGroupMootSeat(groupId, mootId, input.seat, targetUserId, userId);
    },

    /** @param {string} userId @param {string} groupId @param {string} mootId */
    async beginGroupMoot(userId, groupId, mootId) {
      await requireGroupMember(groupId, userId);
      const mootData = await studyRepo.findGroupMootRow(groupId, mootId);
      if (!mootData) throw notFound("Group moot not found.");
      const { row } = mootData;
      if (!row.seat_appellant || !row.seat_respondent || !row.seat_bench) {
        throw badRequest("Fill the appellant, respondent and bench seats first.");
      }
      return studyRepo.beginGroupMoot(groupId, mootId, userId);
    },

    /** @param {string} userId @param {string} groupId @param {string} mootId @param {{ text?: string, demoDraft?: boolean }} input */
    async submitGroupMootTurn(userId, groupId, mootId, input) {
      await requireGroupMember(groupId, userId);
      const mootData = await studyRepo.findGroupMootRow(groupId, mootId);
      if (!mootData) throw notFound("Group moot not found.");
      const { row, turns } = mootData;
      if (row.status !== "active") {
        throw badRequest("This moot is not accepting submissions.");
      }
      const topic = await studyRepo.findTopicById(row.problem_id);
      if (!topic) throw notFound("Moot problem not found.");

      const idx = turns.length;
      const side = idx % 2 === 0 ? "appellant" : "respondent";
      const seatUserId = (side === "appellant" ? row.seat_appellant : row.seat_respondent) ?? userId;
      let body = (input.text ?? "").trim();

      if (input.demoDraft) {
        body =
          side === "appellant"
            ? `May it please the court. It is submitted that ${lowerFirst(firstSentence(topic.rule))} Accordingly, the appellant asks the court to allow the appeal.`
            : `My Lord, the respondent submits that ${lowerFirst(resolveTokens((topic.counter ?? [])[Math.floor(idx / 2) % Math.max(1, (topic.counter ?? []).length)] ?? (topic.counter ?? [])[0] ?? ""))}`;
      } else {
        if (seatUserId !== userId) {
          throw forbidden("It is another member's turn. Wait for them, or use the demo draft.");
        }
        if (body.length < 40) {
          throw badRequest("Make a fuller submission: a few sentences, as you would to the bench.");
        }
      }

      const benchList = topic.bench ?? [];
      const benchQuestion = benchList[idx % Math.max(1, benchList.length)] ?? "";
      const nextStatus = idx + 1 >= Number(row.total_turns) ? "judging" : "active";

      return studyRepo.addGroupMootTurn({
        groupId,
        mootId,
        turnNumber: idx + 1,
        side,
        authorId: seatUserId,
        body,
        benchQuestion,
        demoDraft: Boolean(input.demoDraft),
        nextStatus,
        viewerId: userId,
      });
    },

    /** @param {string} userId @param {string} groupId @param {string} mootId @param {{ appellantScore: number, respondentScore: number, comment?: string, demoDraft?: boolean }} input */
    async submitGroupMootVerdict(userId, groupId, mootId, input) {
      await requireGroupMember(groupId, userId);
      const mootData = await studyRepo.findGroupMootRow(groupId, mootId);
      if (!mootData) throw notFound("Group moot not found.");
      const { row, turns } = mootData;
      if (row.status !== "judging") {
        throw badRequest("The bench can only score once all rounds are done.");
      }

      let a = Number(input.appellantScore);
      let r = Number(input.respondentScore);
      let comment = (input.comment ?? "").trim();

      if (input.demoDraft) {
        const topic = await studyRepo.findTopicById(row.problem_id);
        const sources = topic ? await studyRepo.listSourcesByIds(topic.sourceIds ?? []) : [];
        const keys = sources.map(
          (s) => s.shortLabel.toLowerCase().split(" ")[0]?.replace(/[^a-z0-9]/g, "") ?? "",
        );
        const score = (side) => {
          const txt = turns
            .filter((t) => t.side === side)
            .map((t) => (t.body ?? t.text ?? "").toLowerCase())
            .join(" ");
          const cited = keys.filter((k) => k.length > 2 && txt.includes(k)).length;
          return Math.max(3, Math.min(10, 4 + cited * 2 + Math.min(2, Math.floor(txt.length / 400))));
        };
        a = score("appellant");
        r = score("respondent");
        comment =
          "Demo draft: scored on authorities cited and depth of submission. A real bench member should replace this.";
      } else {
        if (row.seat_bench && row.seat_bench !== userId) {
          throw forbidden("Only the member seated on the bench may deliver the verdict.");
        }
        if (!comment) throw badRequest("Add a short comment for the advocates.");
      }

      const winner = a === r ? "draw" : a > r ? "appellant" : "respondent";
      return studyRepo.saveGroupMootVerdict({
        groupId,
        mootId,
        appellantScore: a,
        respondentScore: r,
        comment,
        winner,
        demoDraft: Boolean(input.demoDraft),
        viewerId: userId,
      });
    },
  };
}
