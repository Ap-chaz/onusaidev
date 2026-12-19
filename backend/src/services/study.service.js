import { createHash, randomBytes, randomUUID } from "node:crypto";

import { hasOfflinePackAccess, hasPaidFeatureAccess } from "../config/plans.js";
import { badRequest, forbidden, notFound } from "../utils/app-error.js";
import { computeUnitMastery } from "../utils/mastery.js";
import { scheduleSm2 } from "../utils/sm2.js";
import { computeStreakDays } from "../utils/streak.js";

const DAY_MS = 86_400_000;
/** New (never reviewed) cards introduced per unit per day. */
export const NEW_CARDS_PER_UNIT_PER_DAY = 5;
const SYNC_TTL_MS = 5 * 60_000;
const NAIROBI_OFFSET_MS = 3 * 3_600_000;

/** Start of the current Africa/Nairobi day as a UTC timestamp. */
const nairobiDayStart = (ms) =>
  Math.floor((ms + NAIROBI_OFFSET_MS) / DAY_MS) * DAY_MS - NAIROBI_OFFSET_MS;

/** @param {any} s a legal_sources row */
function cardFromSource(s) {
  const front = s.type === "case" ? s.title : (s.principle ?? s.title);
  const back = {
    ratio: s.ratio ?? s.excerpt,
    ...(s.section ? { section: s.section } : {}),
    citation: `${s.title}, ${s.citation}`,
  };
  const unitId = s.unitId ?? "contract";
  const contentHash = createHash("sha1")
    .update(JSON.stringify([unitId, front, back]))
    .digest("hex")
    .slice(0, 16);
  return { id: `card-${s.id}`, unitId, front, back, sourceId: s.id, contentHash };
}

/** Days until the next review for each rating (0 = same session). */
const previewDays = (card, rating, t) => scheduleSm2(card, rating, new Date(t)).intervalDays;

const isNewCard = (c) => !c.lastReviewedAt && !(c.repetitions > 0) && !(c.intervalDays > 0);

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
export function createStudyService({
  repos,
  grader = null,
  getAiService = () => null,
  now = () => new Date(),
}) {
  const studyRepo = repos.study;

  /**
   * The student asked for these cards: make sure each exists and is in today's deck.
   * `created` counts cards newly added to the active deck (inserted, or lifted out of the
   * daily new-card queue); cards already being studied are not counted.
   */
  async function addSourcesToDeck(userId, sources) {
    let created = 0;
    for (const s of sources) {
      const want = cardFromSource(s);
      const have = await studyRepo.findFlashcard(userId, want.id);
      if (!have) {
        await studyRepo.insertFlashcard(userId, {
          ...want,
          custom: false,
          pinned: true,
          dueAt: now().toISOString(),
          intervalDays: 0,
        });
        created += 1;
      } else if ((await pinIfQueued(userId, have)).created) {
        created += 1;
      }
    }
    return { created };
  }

  /** Pin a not-yet-started card so it skips the daily limit. */
  async function pinIfQueued(userId, card) {
    if (!isNewCard(card) || card.pinned) return { created: 0 };
    await studyRepo.pinFlashcard(userId, card.id);
    return { created: 1 };
  }

  const lastSync = new Map();

  /**
   * Keep a student's deck in step with the live corpus: add cards for new sources, refresh the
   * text of changed ones (never their schedule), and drop cards whose source was removed
   * unless the student has already reviewed them or asked for them.
   * @param {string} userId @param {{ force?: boolean }} [opts]
   */
  async function syncDeck(userId, { force = false } = {}) {
    const t = now().getTime();
    if (!force && t - (lastSync.get(userId) ?? 0) < SYNC_TTL_MS) return;
    const [sources, cards] = await Promise.all([
      studyRepo.listSources(),
      studyRepo.listFlashcards(userId),
    ]);
    const byId = new Map(cards.map((c) => [c.id, c]));
    const live = new Set();
    for (const s of sources) {
      const want = cardFromSource(s);
      live.add(want.id);
      const have = byId.get(want.id);
      if (!have) {
        await studyRepo.insertFlashcard(userId, {
          ...want,
          custom: false,
          dueAt: new Date(t).toISOString(),
          intervalDays: 0,
        });
      } else if (!have.custom && have.contentHash !== want.contentHash) {
        await studyRepo.updateFlashcardContent(userId, want.id, want);
      }
    }
    const orphans = cards
      .filter((c) => c.sourceId && !c.custom && !live.has(c.id) && c.id.startsWith("card-"))
      .filter((c) => isNewCard(c) && !c.pinned)
      .map((c) => c.id);
    await studyRepo.deleteFlashcards(userId, orphans);
    lastSync.set(userId, t);
  }
  const ensureStarterFlashcards = syncDeck;

  /** Annotate cards with their study state and apply the per-unit daily new-card limit. */
  function buildQueue(cards) {
    const t = now().getTime();
    const dayStart = nairobiDayStart(t);
    const introducedToday = new Map();
    for (const c of cards) {
      if (c.firstReviewedAt && Date.parse(c.firstReviewedAt) >= dayStart) {
        introducedToday.set(c.unitId, (introducedToday.get(c.unitId) ?? 0) + 1);
      }
    }
    const fresh = cards
      .filter((c) => isNewCard(c) && !c.pinned)
      .sort((a, b) => a.id.localeCompare(b.id));
    const allowed = new Set();
    const used = new Map();
    for (const c of fresh) {
      const left = NEW_CARDS_PER_UNIT_PER_DAY - (introducedToday.get(c.unitId) ?? 0);
      const taken = used.get(c.unitId) ?? 0;
      if (taken < left) {
        allowed.add(c.id);
        used.set(c.unitId, taken + 1);
      }
    }
    return cards.map((c) => {
      const isNew = isNewCard(c);
      const state = isNew
        ? "new"
        : c.repetitions >= 2 || c.intervalDays >= 6
          ? "review"
          : "learning";
      const queued = isNew && !c.pinned && !allowed.has(c.id);
      const {
        contentHash: _h,
        createdAt: _c,
        firstReviewedAt: _f,
        lastReviewedAt: _l,
        ...rest
      } = c;
      const next = Object.fromEntries(
        ["again", "hard", "good", "easy"].map((r) => [r, previewDays(c, r, t)]),
      );
      return { ...rest, state, queued, next };
    });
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
      let feedback = "";
      const [source] = await studyRepo.listSourcesByIds([q.sourceId]);
      if (q.type !== "mcq" && grader && (input.answerText ?? "").trim().length > 10) {
        const graded = await grader.gradeShortAnswer({
          prompt: q.prompt,
          answer: input.answerText ?? "",
          keyPoints: q.keyPoints ?? [],
          expected: q.expected,
          sources: source ? [source] : [],
        });
        if (graded) {
          correct = graded.correct;
          feedback = graded.feedback;
        }
      }
      if (q.type === "mcq") {
        correct = input.optionId === q.correctOption;
      } else if (!feedback) {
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

      return {
        questionId: q.id,
        correct,
        ...(feedback ? { feedback } : {}),
        explanation: q.explanation,
        expected: q.expected,
        source,
      };
    },

    getPastPapers() {
      return studyRepo.listPastPapers();
    },

    /**
     * Solve a past-paper question with Onus using a cache-first strategy:
     * - If `cached_irac_solution` already exists: 0 LLM calls, increment `platform_daily_usage.cached_hits`.
     *   - Active paid pass (or staff): return full solution at 0 credits.
     *   - Free tier: return a 3-line preview + upgrade modal message.
     * - If NOT cached: deduct 3 credits via `creditDeduction.deduct()`, run Problem-Question IRAC pipeline,
     *   save verified output to `cached_irac_solution`, and return full answer (refunding if fallback/error).
     *
     * @param {any} user
     * @param {string} paperId
     * @param {{ creditDeduction?: { cost: number, deferred?: boolean, deduct?: () => Promise<any>, refund?: () => Promise<any> } }} [options]
     */
    async solvePastPaper(user, paperId, options = {}) {
      const paper = await studyRepo.findPastPaperKey(paperId);
      if (!paper) throw notFound("Past-paper question not found.");

      const cached =
        typeof paper.cachedIracSolution === "string" ? paper.cachedIracSolution.trim() : "";

      if (cached) {
        if (typeof repos.platformUsage?.incrementCachedHits === "function") {
          repos.platformUsage.incrementCachedHits(1).catch(() => undefined);
        }
        if (hasOfflinePackAccess(user)) {
          return {
            paperId: paper.id,
            title: paper.title,
            unitId: paper.unitId,
            cached: true,
            locked: false,
            creditsCharged: 0,
            solution: cached,
            cachedAt: paper.cachedAt,
          };
        }

        const lines = cached
          .split(/\r?\n/)
          .map((l) => l.trimEnd())
          .filter((l) => l.trim().length > 0);
        const preview =
          lines.length > 0
            ? lines.slice(0, 3).join("\n")
            : cached.slice(0, 320);

        return {
          paperId: paper.id,
          title: paper.title,
          unitId: paper.unitId,
          cached: true,
          locked: true,
          creditsCharged: 0,
          preview,
          message:
            "Full Verified IRAC Solution ready — unlock with Exam Pass KES 150 or Semester Pass KES 750",
          cachedAt: paper.cachedAt,
        };
      }

      const aiService = getAiService();
      if (!aiService || typeof aiService.generateDraftForQuestion !== "function") {
        throw badRequest("AI solver is temporarily unavailable. Please try again later.");
      }

      const deduction = options.creditDeduction;
      let creditsCharged = 0;
      let updatedUser = user;
      if (deduction?.deferred && typeof deduction.deduct === "function") {
        const res = await deduction.deduct();
        if (!res?.ok) {
          return {
            insufficientCredits: true,
            user: res?.user ?? user,
          };
        }
        creditsCharged = deduction.cost ?? 3;
        updatedUser = res.user ?? user;
      }

      let draft;
      try {
        draft = await aiService.generateDraftForQuestion({
          questionId: paper.id,
          questionText: `${paper.title}. ${paper.question ?? ""}`.trim(),
          unitId: paper.unitId,
          mode: "exam_answer",
        });
      } catch (err) {
        if (creditsCharged > 0 && typeof deduction?.refund === "function") {
          await deduction.refund().catch(() => undefined);
        }
        throw err;
      }

      const solution = String(draft?.answerMarkdown ?? "").trim();
      const verified = draft?.reasoningCheck !== "not_run" && Boolean(solution);
      if (!verified && creditsCharged > 0 && typeof deduction?.refund === "function") {
        updatedUser = (await deduction.refund().catch(() => updatedUser)) ?? updatedUser;
        creditsCharged = 0;
      }

      const savedAt = now();
      if (verified && typeof studyRepo.savePastPaperSolution === "function") {
        await studyRepo.savePastPaperSolution(paper.id, solution, savedAt);
      }

      return {
        paperId: paper.id,
        title: paper.title,
        unitId: paper.unitId,
        cached: false,
        locked: false,
        savedToCache: verified,
        creditsCharged,
        solution,
        cachedAt: verified ? savedAt.toISOString() : null,
        reasoningCheck: draft?.reasoningCheck ?? "not_run",
        updatedUser,
      };
    },

    /**
     * Admin / lecturer reviewer override for a past-paper question's cached IRAC solution.
     * @param {string} paperId
     * @param {string} solutionMarkdown
     */
    async overridePastPaperSolution(paperId, solutionMarkdown) {
      const paper = await studyRepo.findPastPaperKey(paperId);
      if (!paper) throw notFound("Past-paper question not found.");
      const clean = String(solutionMarkdown ?? "").trim();
      if (clean.length < 20) {
        throw badRequest("Solution must be at least 20 characters.");
      }
      const savedAt = now();
      await studyRepo.savePastPaperSolution(paper.id, clean, savedAt);
      return {
        paperId: paper.id,
        cached: true,
        solution: clean,
        cachedAt: savedAt.toISOString(),
      };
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
      const bandFor = (p) =>
        p >= 0.8
          ? "A — Distinction"
          : p >= 0.65
            ? "B — Merit"
            : p >= 0.5
              ? "C — Pass"
              : "D — Needs work";
      const band = bandFor(pct);
      const modelOutlineFor = () =>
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
            ]);

      await studyRepo.touchActivity(userId);

      const authoritySources = authorities.map((a) => sourceMap.get(a.sourceId)).filter(Boolean);
      const ai = grader
        ? await grader.gradeIrac({
            questionText: input.questionText,
            answer: input.answer,
            sources: authoritySources,
            deterministic: { score, outOf, band, components },
          })
        : null;
      let result;
      if (ai) {
        const aiScore = ai.components.reduce((n, c) => n + c.score, 0);
        const aiPct = aiScore / outOf;
        result = {
          band: bandFor(aiPct),
          score: aiScore,
          outOf,
          components: ai.components,
          marking: "ai",
          strengths: ai.strengths,
          improvements: ai.improvements,
          ...(ai.overall ? { overall: ai.overall } : {}),
          missedAuthorities: missed.map((m) => sourceMap.get(m.sourceId)).filter(Boolean),
          modelOutline: modelOutlineFor(),
        };
      } else {
        result = {
          band,
          score,
          outOf,
          components,
          marking: "deterministic",
          missedAuthorities: missed.map((m) => sourceMap.get(m.sourceId)).filter(Boolean),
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
      }

      if (typeof studyRepo.saveIracAttempt === "function") {
        const attemptId = randomUUID();
        await studyRepo.saveIracAttempt({
          id: attemptId,
          userId,
          paperId: input.paperId ?? null,
          unitId: input.unitId,
          questionText: input.questionText.trim(),
          answerText: input.answer.trim(),
          band: result.band,
          score: result.score,
          outOf: result.outOf,
          review: result,
        });
        return { ...result, attemptId };
      }

      return result;
    },

    /** @param {string} userId */
    listIracAttempts(userId) {
      if (typeof studyRepo.listIracAttempts !== "function") return Promise.resolve([]);
      return studyRepo.listIracAttempts(userId);
    },

    /** @param {string} userId @param {string} attemptId */
    async deleteIracAttempt(userId, attemptId) {
      if (typeof studyRepo.deleteIracAttempt !== "function") {
        throw notFound("IRAC attempt not found.");
      }
      const deleted = await studyRepo.deleteIracAttempt(userId, attemptId);
      if (!deleted) throw notFound("IRAC attempt not found.");
    },

    // ---- Flashcards & Revision Progress -------------------------------------------------------

    /** @param {string} userId */
    async getFlashcards(userId) {
      await syncDeck(userId);
      return buildQueue(await studyRepo.listFlashcards(userId));
    },

    /** @param {string} userId @param {string} cardId @param {"again"|"hard"|"good"|"easy"} rating */
    async rateFlashcard(userId, cardId, rating) {
      const existing = await studyRepo.findFlashcard(userId, cardId);
      if (!existing) throw notFound("Flashcard not found.");
      const reviewedAt = now();
      const next = scheduleSm2(existing, rating, reviewedAt);
      const saved = await studyRepo.updateFlashcardSchedule(userId, cardId, {
        ...next,
        reviewedAt,
      });
      return buildQueue([saved])[0];
    },

    /** @param {string} userId @param {{ unitId: string, front: string, ratio: string, section?: string, citation?: string }} input */
    async createFlashcard(userId, input) {
      const card = await studyRepo.insertFlashcard(userId, {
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
      return buildQueue([card])[0];
    },

    /** @param {string} userId @param {{ messageId: string, sourceIds?: string[] }} input */
    async createFlashcardsFromAnswer(userId, input) {
      let ids = input.sourceIds ?? [];
      if (!ids.length && repos.ai) {
        const msg = await repos.ai.findMessageForUser(input.messageId, userId);
        ids = (msg?.message?.sources ?? []).map((s) => s.id).filter(Boolean);
      }
      if (!ids.length) {
        throw badRequest("There are no verified sources in this answer to turn into flashcards.");
      }
      const sources = await studyRepo.listSourcesByIds(ids);
      return addSourcesToDeck(userId, sources);
    },

    /** @param {any} user @param {{ messageId: string, title?: string }} input */
    async createNoteFromAnswer(user, input) {
      const allowed = await hasPaidFeatureAccess(user, repos);
      if (!allowed) {
        throw forbidden(
          "Upgrade to a paid plan (Exam Crunch or Semester Scholar) to turn answers into study notes.",
        );
      }
      if (!repos.ai) throw badRequest("AI history is unavailable.");
      const found = await repos.ai.findMessageForUser(input.messageId, user.id);
      const msg = found?.message;
      if (!msg || msg.role !== "assistant") {
        throw notFound("Answer not found.");
      }
      const cleaned = String(msg.contentMarkdown ?? "")
        .replace(/Educational legal study aid only\s*—\s*not a substitute for professional legal advice\.?/gi, "")
        .replace(/\*?General legal reference\s*—\s*not yet in Onus's verified Kenyan corpus;[^\n]*\*?/gi, "")
        .trim();
      if (!cleaned) {
        throw badRequest("This answer has no content to save as notes.");
      }
      const sources = Array.isArray(msg.sources) ? msg.sources : [];
      const primary = sources[0];
      const heading = input.title?.trim() || primary?.shortLabel || primary?.title || "Onus Study Notes";
      const citationsBlock = sources.length
        ? `\n\n### Verified Sources\n${sources
            .map((s) => `- **${s.shortLabel ?? s.title}**${s.citation ? ` (${s.citation})` : ""}${s.principle ? ` — ${s.principle}` : ""}`)
            .join("\n")}`
        : "";
      const noteBody = `## ${heading}\n\n${cleaned}${citationsBlock}`.slice(0, 12000);
      const targetId = String(primary?.id ?? "study-notes").slice(0, 64);
      const targetLabel = String(primary?.shortLabel ?? primary?.title ?? "Study Notes").slice(0, 240);
      return studyRepo.addNote({
        id: randomUUID(),
        userId: user.id,
        targetId,
        targetLabel,
        body: noteBody,
        createdAt: now(),
      });
    },

    /** @param {string} userId @param {string} briefId */
    async createFlashcardsFromBrief(userId, briefId) {
      const brief = await studyRepo.findBriefById(briefId);
      if (!brief) throw notFound("Brief not found.");
      const [src] = await studyRepo.listSourcesByIds([briefId]);
      if (src) return addSourcesToDeck(userId, [src]);
      // A brief with no matching source row still gets a card of its own.
      const cardId = `card-${briefId}`;
      const existing = await studyRepo.findFlashcard(userId, cardId);
      if (existing) return pinIfQueued(userId, existing);
      await studyRepo.insertFlashcard(userId, {
        id: cardId,
        unitId: brief.unitId,
        front: brief.caseName,
        back: {
          ratio: brief.ratioDecidendi,
          citation: `${brief.caseName} ${brief.citation}`,
        },
        sourceId: briefId,
        custom: false,
        pinned: true,
        dueAt: now().toISOString(),
        intervalDays: 0,
      });
      return { created: 1 };
    },

    /** @param {string} userId */
    async getProgress(userId) {
      await syncDeck(userId);
      const [units, stats, rawCards, briefs] = await Promise.all([
        studyRepo.listUnits(),
        studyRepo.getProgressStats(userId),
        studyRepo.listFlashcards(userId),
        studyRepo.listBriefs(),
      ]);
      const cards = buildQueue(rawCards);
      const currentMs = now().getTime();
      const today = new Date(currentMs).toISOString().slice(0, 10);
      const yesterday = new Date(currentMs - DAY_MS).toISOString().slice(0, 10);
      const streakDays = computeStreakDays(stats.activityDates, today, yesterday);
      const totalAttempts = stats.attempts.length;
      const correctAttempts = stats.attempts.filter((a) => a.correct).length;
      const quizAccuracy = totalAttempts ? Math.round((correctAttempts / totalAttempts) * 100) : 0;
      const studied = new Set(stats.studiedBriefIds ?? []);
      const reviewedById = new Map(rawCards.map((c) => [c.id, c]));
      const dueFlashcards = cards.filter(
        (c) => !c.queued && Date.parse(c.dueAt) <= currentMs,
      ).length;

      return {
        casesStudied: stats.casesStudied,
        quizAccuracy,
        streakDays,
        dueFlashcards,
        units: units.map((u) => {
          const unitBriefs = briefs.filter((b) => b.unitId === u.id);
          const m = computeUnitMastery({
            attempts: stats.attempts.filter((a) => a.unitId === u.id),
            cards: cards
              .filter((c) => c.unitId === u.id)
              .map((c) => ({ ...c, lastReviewedAt: reviewedById.get(c.id)?.lastReviewedAt })),
            briefsTotal: unitBriefs.length,
            briefsStudied: unitBriefs.filter((b) => studied.has(b.id)).length,
          });
          return {
            unitId: u.id,
            name: u.name,
            mastery: m.mastery,
            weak: m.weak,
            status: m.status,
            signals: m.signals,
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
      const updated = await studyRepo.toggleGroupReading(groupId, itemId, userId);
      if (!updated) throw notFound("Reading item not found.");
      return updated;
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
      const group = await requireGroupMember(groupId, userId);
      const topic = await studyRepo.findTopicById(problemId);
      if (!topic) throw notFound("Moot problem not found.");
      const open = group.moots.find(
        (m) => m.status === "setup" || m.status === "active" || m.status === "judging",
      );
      if (open) {
        if (open.problemId === topic.id) return group;
        throw badRequest("Finish or close the open moot before you start another.");
      }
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
      if (row.status !== "setup") {
        throw badRequest("This moot has already started or ended.");
      }
      if (!row.seat_appellant || !row.seat_respondent || !row.seat_bench) {
        throw badRequest("Fill the appellant, respondent and bench seats first.");
      }
      return studyRepo.beginGroupMoot(groupId, mootId, userId);
    },

    /** @param {string} userId @param {string} groupId @param {string} mootId @param {{ draftSubmission?: string, draftVerdict?: { appellantScore: number, respondentScore: number, comment: string } }} [input] */
    async closeGroupMoot(userId, groupId, mootId, input = {}) {
      await requireGroupMember(groupId, userId);
      const mootData = await studyRepo.findGroupMootRow(groupId, mootId);
      if (!mootData) throw notFound("Group moot not found.");
      const { row, turns } = mootData;
      if (row.status === "complete") {
        throw badRequest("This moot is already complete.");
      }
      if (row.status === "closed") {
        throw badRequest("This moot is already closed.");
      }

      const draftText = (input?.draftSubmission ?? "").trim();
      if (row.status === "active" && draftText) {
        const idx = turns.length;
        const side = idx % 2 === 0 ? "appellant" : "respondent";
        const seatUserId =
          (side === "appellant" ? row.seat_appellant : row.seat_respondent) ?? userId;
        if (seatUserId === userId) {
          const topic = await studyRepo.findTopicById(row.problem_id);
          const benchList = topic?.bench ?? [];
          const benchQuestion = benchList[idx % Math.max(1, benchList.length)] ?? "";
          await studyRepo.addGroupMootTurn({
            groupId,
            mootId,
            turnNumber: idx + 1,
            side,
            authorId: seatUserId,
            body: draftText,
            benchQuestion,
            demoDraft: false,
            nextStatus: "closed",
            viewerId: userId,
          });
          return (await studyRepo.findGroupForMember(groupId, userId)).group;
        }
      }

      const dv = input?.draftVerdict;
      if (
        row.status === "judging" &&
        dv &&
        (dv.comment ?? "").trim() &&
        (!row.seat_bench || row.seat_bench === userId)
      ) {
        const a = Number(dv.appellantScore);
        const r = Number(dv.respondentScore);
        const winner = a === r ? "draw" : a > r ? "appellant" : "respondent";
        return studyRepo.saveGroupMootVerdict({
          groupId,
          mootId,
          appellantScore: a,
          respondentScore: r,
          comment: dv.comment.trim(),
          winner,
          demoDraft: false,
          viewerId: userId,
        });
      }

      return studyRepo.closeGroupMoot(groupId, mootId, userId);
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
      const seatUserId =
        (side === "appellant" ? row.seat_appellant : row.seat_respondent) ?? userId;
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
          (s) =>
            s.shortLabel
              .toLowerCase()
              .split(" ")[0]
              ?.replace(/[^a-z0-9]/g, "") ?? "",
        );
        const score = (side) => {
          const txt = turns
            .filter((t) => t.side === side)
            .map((t) => (t.body ?? t.text ?? "").toLowerCase())
            .join(" ");
          const cited = keys.filter((k) => k.length > 2 && txt.includes(k)).length;
          return Math.max(
            3,
            Math.min(10, 4 + cited * 2 + Math.min(2, Math.floor(txt.length / 400))),
          );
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
      const updated = await studyRepo.saveGroupMootVerdict({
        groupId,
        mootId,
        appellantScore: a,
        respondentScore: r,
        comment,
        winner,
        demoDraft: Boolean(input.demoDraft),
        viewerId: userId,
      });
      if (repos.connect?.recordMatchedMootResult) {
        await repos.connect.recordMatchedMootResult(mootId, winner);
      }
      return updated;
    },
  };
}
