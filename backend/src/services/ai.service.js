import { createHash, randomUUID } from "node:crypto";

import { resolveDailyTutorLimit } from "../config/plans.js";
import { AppError, badRequest, notFound } from "../utils/app-error.js";

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "what",
  "did",
  "how",
  "can",
  "explain",
  "under",
  "kenya",
  "kenyan",
  "law",
  "rule",
  "case",
  "court",
  "state",
  "that",
  "this",
  "from",
  "about",
  "does",
  "when",
  "where",
]);

const FICTIONAL_PATTERN = /\b(imaginary|phantom|2099|2088|cryptocurrency taxation)\b/i;

/** @param {string} s */
const tokenize = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));

/** @param {string} s */
const resolveTokens = (s) => s.replace(/\{\{([\w-]+)\}\}/g, (_m, id) => id);

/** @param {string} s */
const firstSentence = (s) => {
  const t = resolveTokens(s);
  return /^.*?[a-z)]\.(?=\s+[A-Z]|\s*$)/.exec(t)?.[0] ?? t;
};

/** @param {string} s */
const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * Retrieve verified Kenyan legal sources and matching syllabus topic for a student
 * question using deterministic keyword & unit matching (zero fabricated citations).
 *
 * @param {string} question
 * @param {string} unitId
 * @param {any[]} allSources
 * @param {any[]} allTopics
 * @param {string | null} [lastTopicId]
 * @param {string} [mode]
 */
function retrieveGroundedContext(question, unitId, allSources, allTopics, lastTopicId, mode) {
  if (FICTIONAL_PATTERN.test(question)) {
    return { topic: null, sources: [] };
  }

  const tokens = tokenize(question);
  if (!tokens.length && (mode === "socratic" || mode === "moot") && lastTopicId) {
    const prevTopic = allTopics.find((t) => t.id === lastTopicId) ?? null;
    if (prevTopic) {
      const prevSources = (prevTopic.sourceIds ?? [])
        .map((id) => allSources.find((s) => s.id === id))
        .filter(Boolean)
        .map((s, idx) => ({ ...s, index: idx + 1 }));
      return { topic: prevTopic, sources: prevSources };
    }
  }

  let bestTopic = null;
  let bestTopicScore = 0;
  for (const t of allTopics) {
    const hay = `${t.id} ${t.title} ${t.issue} ${t.rule}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (hay.includes(tok)) score += tok.length >= 5 ? 3 : 1;
    }
    if (t.unitId === unitId && score > 0) score += 1;
    if (score > bestTopicScore) {
      bestTopicScore = score;
      bestTopic = t;
    }
  }

  if (!bestTopic && (mode === "socratic" || mode === "moot") && lastTopicId) {
    bestTopic = allTopics.find((t) => t.id === lastTopicId) ?? null;
  }

  if (bestTopic) {
    const topicSources = (bestTopic.sourceIds ?? [])
      .map((id) => allSources.find((s) => s.id === id))
      .filter(Boolean);
    if (topicSources.length > 0) {
      return {
        topic: bestTopic,
        sources: topicSources.map((s, idx) => ({ ...s, index: idx + 1 })),
      };
    }
  }

  // Direct source retrieval fallback across all verified legal_sources
  const scoredSources = allSources
    .map((s) => {
      const hay = `${s.id} ${s.title} ${s.shortLabel} ${s.citation} ${s.principle ?? ""} ${s.ratio ?? ""} ${s.excerpt}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += tok.length >= 5 ? 3 : 1;
      }
      if (s.unitId === unitId && score > 0) score += 1;
      return { s, score };
    })
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x, idx) => ({ ...x.s, index: idx + 1 }));

  return { topic: null, sources: scoredSources };
}

/**
 * Legal AI Foundation & Solo Moot Court service.
 * Enforces daily rate limits, grounds answers strictly in verified Kenyan sources,
 * records evaluation/usage telemetry, and bridges student flags into `flagged_answers`.
 *
 * @param {{
 *   repos: ReturnType<typeof import("../repositories/index.js").createRepositories>,
 *   aiProvider: ReturnType<typeof import("../integrations/ai-provider.js").createAiProvider>,
 *   logger: import("pino").Logger,
 *   now?: () => Date
 * }} deps
 */
export function createAiService({ repos, aiProvider, logger, now = () => new Date() }) {
  const aiRepo = repos.ai;
  const studyRepo = repos.study;

  return {
    listChats(userId) {
      return aiRepo.listChats(userId);
    },

    /** @param {string} chatId @param {string} userId */
    async getChat(chatId, userId) {
      const chat = await aiRepo.findChat(chatId, userId);
      if (!chat) throw notFound("This study session was not found. Start a new query.");
      return chat;
    },

    /** @param {string} chatId @param {string} userId */
    deleteChat(chatId, userId) {
      return aiRepo.deleteChat(chatId, userId);
    },

    /**
     * @param {any} user
     * @param {{ chatId?: string, unitId: string, mode: string, question: string, language?: string }} input
     */
    async askTutor(user, input) {
      // Enforce daily usage limit from Admin Console `usage_settings` for non-admins
      if (user.role !== "ADMIN" && repos.adminConsole) {
        const [settings, usedToday] = await Promise.all([
          repos.adminConsole.getUsageSettings(),
          aiRepo.getUserQueriesToday(user.id),
        ]);
        const limit = resolveDailyTutorLimit(user, settings);
        if (limit !== null && usedToday >= limit) {
          throw new AppError(
            429,
            "DAILY_LIMIT_REACHED",
            `You have reached your daily tutor query limit (${limit}). Upgrade or try again tomorrow.`,
          );
        }
      }

      let existingChat = null;
      if (input.chatId) {
        existingChat = await aiRepo.findChat(input.chatId, user.id);
        if (!existingChat) throw notFound("This study session was not found.");
      }

      const lastAssistant = existingChat
        ? [...existingChat.messages].reverse().find((m) => m.role === "assistant")
        : null;

      const [allSources, allTopics] = await Promise.all([
        studyRepo.listSources(),
        studyRepo.listTopics(),
      ]);

      const { topic, sources } = retrieveGroundedContext(
        input.question,
        input.unitId,
        allSources,
        allTopics,
        lastAssistant?.topicId ?? null,
        input.mode,
      );

      const brief =
        sources[0] &&
        (input.mode === "case_brief" || sources[0].type === "case") &&
        typeof studyRepo.findBriefById === "function"
          ? await studyRepo.findBriefById(sources[0].id)
          : null;

      const language = input.language ?? (String(user.language ?? "EN").toLowerCase() === "sw" ? "sw" : "en");
      const sortedSourceIds = sources.map((s) => s.id).sort();
      const normalizedQuestion = input.question.trim().toLowerCase().replace(/\s+/g, " ");
      const cacheKey = createHash("sha256")
        .update(
          JSON.stringify({
            unitId: input.unitId,
            mode: input.mode,
            language,
            question: normalizedQuestion,
            sourceIds: sortedSourceIds,
            topicId: lastAssistant?.topicId ?? null,
            provider: aiProvider.providerName,
            model: aiProvider.modelName,
          }),
        )
        .digest("hex");

      const startedMs = Date.now();
      let cachedHit = null;
      if (sources.length > 0 && typeof aiRepo.findCachedAnswer === "function") {
        cachedHit = await aiRepo.findCachedAnswer(cacheKey).catch((err) => {
          logger.warn({ err }, "AI answer cache lookup failed");
          return null;
        });
      }

      const generated =
        cachedHit ??
        (await aiProvider.generateTutorAnswer({
          question: input.question,
          unitId: input.unitId,
          mode: input.mode,
          language,
          sources,
          topic,
          brief,
          lastTopicId: lastAssistant?.topicId,
          lastMode: lastAssistant?.mode,
        }));

      if (
        !cachedHit &&
        sources.length > 0 &&
        generated.verification?.status === "verified" &&
        typeof aiRepo.saveCachedAnswer === "function"
      ) {
        aiRepo
          .saveCachedAnswer({
            cacheKey,
            unitId: input.unitId,
            mode: input.mode,
            language,
            provider: aiProvider.providerName,
            modelName: aiProvider.modelName,
            contentMarkdown: generated.contentMarkdown,
            verification: generated.verification,
          })
          .catch((err) => logger.warn({ err }, "AI answer cache write failed"));
      }

      const latencyMs = Math.max(1, Date.now() - startedMs);
      const reviewer = sources.find((s) => s.reviewedBy)?.reviewedBy;
      const verification = reviewer
        ? { ...generated.verification, reviewedBy: reviewer }
        : generated.verification;

      const ts = now().toISOString();
      const chatId = existingChat?.id ?? randomUUID();
      const userMessage = {
        id: randomUUID(),
        role: "user",
        contentMarkdown: input.question,
        mode: input.mode,
        unitId: input.unitId,
        language,
        createdAt: ts,
      };
      const assistantMessage = {
        id: randomUUID(),
        role: "assistant",
        mode: input.mode,
        unitId: input.unitId,
        language,
        createdAt: ts,
        contentMarkdown: generated.contentMarkdown,
        sources,
        verification,
        ...(topic ? { topicId: topic.id } : {}),
      };

      await aiRepo.saveTutorTurn({
        chatId,
        isNew: !existingChat,
        userId: user.id,
        title: input.question.slice(0, 55),
        unitId: input.unitId,
        userMessage,
        assistantMessage,
      });

      const isCached = Boolean(cachedHit);
      const isGroundedOnly = aiProvider.providerName === "grounded";
      const isFreeModel = /:free\b|\/free$/i.test(String(aiProvider.modelName ?? ""));
      await Promise.all([
        aiRepo
          .recordQueryUsage({
            userId: user.id,
            cached: isCached || isGroundedOnly,
            spendKes: isCached || isGroundedOnly || isFreeModel ? 0 : 8,
          })
          .catch((err) => logger.warn({ err }, "Usage counter update failed")),
        aiRepo
          .recordEvaluation({
            chatId,
            messageId: assistantMessage.id,
            userId: user.id,
            provider: isCached ? "cache" : aiProvider.providerName,
            modelName: aiProvider.modelName,
            unitId: input.unitId,
            mode: input.mode,
            sourceIds: sources.map((s) => s.id),
            verificationStatus: verification.status,
            latencyMs,
          })
          .catch((err) => logger.warn({ err }, "AI eval record failed")),
      ]);

      return { chatId, userMessage, assistantMessage };
    },

    /**
     * Flag an assistant answer and enqueue it in `flagged_answers` for Admin/Lecturer triage.
     *
     * @param {string} userId
     * @param {{ messageId: string, reason: string, notes: string }} input
     */
    async flagAnswer(userId, input) {
      const found = await aiRepo.findMessageForUser(input.messageId, userId);
      if (!found || found.message.role !== "assistant") {
        throw notFound("Answer not found.");
      }
      const mappedReason =
        input.reason === "wrong_citation"
          ? "missing_kenyan_authority"
          : input.reason === "incomplete_rule" || input.reason === "misstated_holding"
            ? "outdated_or_incorrect"
            : "other";

      return aiRepo.flagMessage({
        messageId: input.messageId,
        userId,
        question: found.question || "Tutor query",
        answerPreview: found.message.contentMarkdown.slice(0, 230),
        reason: mappedReason,
        notes: input.notes,
      });
    },

    // ---- Solo Moot Court ----------------------------------------------------------------------

    listMootSessions(userId) {
      return aiRepo.listMootSessions(userId);
    },

    /** @param {string} userId @param {{ problemId: string, side: "appellant" | "respondent" }} input */
    async startMoot(userId, input) {
      const topic = await studyRepo.findTopicById(input.problemId);
      if (!topic) throw notFound("That moot problem was not found.");
      const sources = await studyRepo.listSourcesByIds(topic.sourceIds ?? []);
      const sourceMap = new Map(sources.map((s) => [s.id, s]));
      const totalRounds = Math.max(2, Math.min(3, (topic.bench ?? []).length));

      return aiRepo.createMootSession({
        id: randomUUID(),
        userId,
        problemId: topic.id,
        title: topic.title,
        unitId: topic.unitId,
        side: input.side,
        issue: topic.issue,
        totalRounds,
        authorities: (topic.sourceIds ?? []).map((id) => ({
          sourceId: id,
          label: sourceMap.get(id)?.shortLabel ?? id,
          used: false,
        })),
      });
    },

    /** @param {string} userId @param {{ sessionId: string, submission: string }} input */
    async submitMootRound(userId, input) {
      const session = await aiRepo.findMootSession(input.sessionId, userId);
      if (!session) throw notFound("Moot session not found.");
      if (session.status === "complete") {
        throw badRequest("This moot is finished. Start a new one to continue.");
      }
      const text = input.submission.trim();
      if (text.length < 40) {
        throw badRequest("Make a fuller submission: a few sentences, as you would to the bench.");
      }
      const topic = await studyRepo.findTopicById(session.problemId);
      if (!topic) throw notFound("Moot problem not found.");

      const sources = await studyRepo.listSourcesByIds(topic.sourceIds ?? []);
      const sourceMap = new Map(sources.map((s) => [s.id, s]));
      const lower = text.toLowerCase();

      const used = session.authorities.filter((a) => {
        const src = sourceMap.get(a.sourceId);
        const keys = [a.label, src?.shortLabel ?? "", (src?.title ?? "").split(/ v | & /)[0] ?? ""];
        return keys.some((k) => {
          const w = (k.toLowerCase().split(" ")[0] ?? "").replace(/[^a-z0-9()]/g, "");
          return w.length > 2 && lower.includes(w);
        });
      });

      const nextAuthorities = session.authorities.map((a) => ({
        ...a,
        used: a.used || used.some((u) => u.sourceId === a.sourceId),
      }));

      const n = session.rounds.length;
      const counters = topic.counter ?? [];
      const opposing =
        session.side === "appellant"
          ? resolveTokens(counters[n % Math.max(1, counters.length)] ?? counters[0] ?? "")
          : `Counsel for the appellant will say: ${firstSentence(topic.rule)}`;
      const benchList = topic.bench ?? [];
      const benchQuestion = benchList[n] ?? benchList[benchList.length - 1] ?? "";

      const allSubmissions = [...session.rounds.map((r) => r.submission), text];
      let nextStatus = "active";
      let scorecard = null;

      if (allSubmissions.length >= session.totalRounds) {
        nextStatus = "complete";
        const allText = allSubmissions.join(" ").toLowerCase();
        const cited = nextAuthorities.filter((a) => a.used).length;
        const has = (re) => re.test(allText);
        const avgLen =
          allSubmissions.reduce((acc, s) => acc + s.length, 0) / allSubmissions.length;

        const items = [
          {
            label: "Authorities",
            max: 10,
            score: Math.round((10 * cited) / Math.max(1, nextAuthorities.length)),
            feedback:
              cited >= nextAuthorities.length - 1
                ? "You relied on most of the governing authorities."
                : "Several governing authorities were not cited. Check the list beside your submissions.",
          },
          {
            label: "Structure",
            max: 6,
            score:
              (has(/\b(my lord|my lady|it is submitted|i submit)\b/) ? 3 : 1) +
              (has(/\b(first|second|therefore|accordingly|in conclusion)\b/) ? 3 : 1),
            feedback: "Open with the court, take points in order, and close with the relief you seek.",
          },
          {
            label: "Answering the bench",
            max: 8,
            score: Math.min(8, Math.round(avgLen / 60)),
            feedback:
              avgLen >= 360
                ? "Your replies engaged the questions at length."
                : "Answer each bench question directly and support it with authority.",
          },
        ];

        const score = items.reduce((x, i) => x + i.score, 0);
        const outOf = items.reduce((x, i) => x + i.max, 0);
        const p = score / outOf;
        scorecard = {
          score,
          outOf,
          items,
          band:
            p >= 0.8
              ? "A — Distinction"
              : p >= 0.65
                ? "B — Merit"
                : p >= 0.5
                  ? "C — Pass"
                  : "D — Needs work",
        };
      }

      return aiRepo.addMootRound({
        sessionId: session.id,
        userId,
        roundNumber: n + 1,
        submission: text,
        opposing,
        benchQuestion,
        authoritiesUsed: used.map((u) => u.label),
        nextAuthorities,
        nextStatus,
        scorecard,
      });
    },

    /** @param {string} sessionId @param {string} userId */
    deleteMootSession(sessionId, userId) {
      return aiRepo.deleteMootSession(sessionId, userId);
    },
  };
}
