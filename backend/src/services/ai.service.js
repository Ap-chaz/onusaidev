import { ensureEntityCoverage } from "./coverage-gate.service.js";
import { retrieveCourseNotes } from "./course-notes.service.js";
import { createHash, randomUUID } from "node:crypto";

import { resolveDailyTutorLimit } from "../config/plans.js";
import { buildInsufficientCreditsPayload } from "../middleware/credits.js";
import { hashQuestionText } from "../repositories/ai.repository.js";
import {
  PIPELINE_VERSION,
  PROMPT_VERSION,
  isProblemQuestion,
} from "../integrations/ai-provider.js";
import {
  findCoveringSourcesForIssue,
  findTopicByDoctrineTag,
  renderProblemDraftToMarkdown,
  runCompletenessCheck,
  runDeterministicCriticChecks,
  verifyAllCitationsAgainstSources,
} from "../integrations/problem-pipeline.js";
import { AppError, badRequest, conflict, notFound } from "../utils/app-error.js";
import { classifyDifficulty } from "../utils/difficulty.js";
import { parseTutorAttachment } from "../utils/tutor-attachment.js";
import { createGradingService } from "./grading.service.js";
import { createGroundingService } from "./grounding.service.js";
import {
  detectSupplementaryIssues,
  pickGraphNeighbours,
  reportStyleQuery,
  issuesNeedingBoost,
  sanitizeProblemAnalysis,
  relatedSourcesForIssue,
} from "./issue-expansion.js";
import { createRetrievalService } from "./retrieval.service.js";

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
 * Legal AI Foundation & Solo Moot Court service.
 * Enforces daily rate limits, grounds answers strictly in verified Kenyan sources,
 * records evaluation/usage telemetry, and bridges student flags into `flagged_answers`.
 *
 * @param {{
 *   repos: ReturnType<typeof import("../repositories/index.js").createRepositories>,
 *   aiProvider: ReturnType<typeof import("../integrations/ai-provider.js").createAiProvider>,
 *   logger: import("pino").Logger,
 *   retrieval?: ReturnType<typeof import("./retrieval.service.js").createRetrievalService>,
 *   now?: () => Date
 * }} deps
 */
const LEGAL_KEYWORD_GUARD =
  /\b(contract|tort|tortious|murder|manslaughter|constitution|constitutional|article|section|cap|act|statute|case|law|legal|advise|liability|negligence|offer|acceptance|consideration|privity|estoppel|muruatetu|carlill|donoghue|sfl|jurisprudence|positivism|natural law|court|appeal|remedy|damages|crime|criminal|precedent|ratio|holding|judgment|plaintiff|defendant|claimant|appellant|respondent|parliament|judiciary|legislature|executive|equity|trust|succession|evidence|defamation|trespass|nuisance|battery|assault|breach|frustration|misrepresentation|duress|illegality|bill of rights|devolution|sovereignty|separation of powers?|checks and balances|judicial review|rule of law|grundnorm|utilitarianism)\b/i;

const CASE_OR_STATUTE_GUARD =
  /(?:\b[A-Z][a-z]+\s+v\.?\s+[A-Z][a-z]+|\[\d{4}\]\s*(?:eKLR|KLR|QB|AC|WLR|EA|All\s*ER)|\b(?:s|sec|art|cap)\.?\s*\d+|\b(?:19|20)\d{2}\b)/;

const LEGAL_FOLLOWUP_GUARD =
  /\b(simplify|simpler|explain|summarize|summarise|elaborate|break\s+down|clarify|expand|shorter|longer|deeper|in\s+depth|more\s+detail(?:ed|s)?|in\s+simple\s+terms|give\s+(?:me\s+)?examples?|irac|make\s+it|rewrite|rephrase|turn\s+it\s+into|convert\s+(?:it\s+)?to|essay|pages?|argu(?:e)?ment|outline|bullet\s+points?|table|compare|contrast|add\s+more|(?:what|which)\s+(?:statutes?|acts?|laws?|sections?|articles?|cases?)|name\s+the\s+(?:statutes?|acts?|laws?|cases?)|(?:sorry,?\s*)?i\s+meant|that\s+case|this\s+question|these\s+facts|those\s+facts|apply\s+here|applies\s+here)\b/i;

const CONVERSATIONAL_META_SIGNAL =
  /(?:\b(?:who\s+(?:created|built|made)\s+you|how\s+accurate\s+are\s+you|can\s+i\s+trust\s+(?:you|your)|are\s+you\s+(?:accurate|reliable|better)|how\s+do\s+you\s+work|what\s+are\s+you|tell\s+me\s+about\s+yourself|onus|this\s+app|this\s+platform|chatbot|hallucinat|chatgpt|claude|gemini|work\s+offline|which\s+units|what\s+units|which\s+subjects|how\s+do\s+i\s+study|study\s+tips|exam\s+tips|prepare\s+for\s+my\s+(?:exam|cat)|stressed|overwhelmed|tell\s+me\s+a\s+joke|who\s+made|who\s+built|alvan)\b)/i;

function isConversationalOrMetaQuestion(
  question,
  mode = "explain_simply",
  lastAssistantWasConversational = false,
) {
  const raw = String(question ?? "").trim();
  if (!raw || raw.length > 220) return false;
  if (LEGAL_KEYWORD_GUARD.test(raw) || CASE_OR_STATUTE_GUARD.test(raw)) return false;
  if (LEGAL_FOLLOWUP_GUARD.test(raw)) return false;
  if (isProblemQuestion(raw, mode)) return false;
  if (lastAssistantWasConversational && raw.length <= 120) return true;
  return CONVERSATIONAL_META_SIGNAL.test(raw);
}

function matchConversationalGreeting(question, language = "en") {
  const raw = String(question ?? "").trim();
  if (!raw || raw.length > 60 || LEGAL_KEYWORD_GUARD.test(raw)) return null;
  const norm = raw
    .toLowerCase()
    .replace(/[^\w\s']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const isSw = language === "sw";

  const greetingRe =
    /^(?:hi|hello|hey|yo|hiya|howdy|greetings|good morning|good afternoon|good evening|habari|jambo|hujambo|mambo|sasa|niaje|shikamoo)(?:\s+(?:onus|onus ai|there|bot|tutor|ai))?$/i;
  const smallTalkRe =
    /^(?:how are you|how is it going|how's it going|what's up|whats up|sup|ukoje|habari yako|mambo vipi)$/i;
  const helpRe =
    /^(?:help|who are you|what can you do|what is onus|what is onus ai|how does this work|start|wewe ni nani|unafanya nini)$/i;
  const thanksRe =
    /^(?:thanks|thank you|thank u|ty|thx|asante|asante sana|shukran|ok|okay|cool|great|nice|awesome|got it|bye|goodbye|see you|kwaheri)$/i;

  if (greetingRe.test(norm) || smallTalkRe.test(norm)) {
    return isSw
      ? [
          "Habari! Mimi ni **Onus AI**, msaidizi wako wa masomo ya sheria ya Kenya.",
          "",
          "Unaweza kuniuliza kuhusu:",
          "- **Kesi na Sheria:** kwa mfano, *Eleza Kifungu cha 50 haki ya kusikilizwa kwa haki* au *Eleza Carlill v Carbolic Smoke Ball Co*",
          "- **Maswali ya mtihani (IRAC):** bandika swali la kesi (Contract, Tort, Constitutional, Criminal, Legal Systems, au SFL)",
          "- **Muhtasari wa kesi:** chagua *Case Brief* na utaje jina la kesi",
          "",
          "Anza kwa kuandika mada au swali hapa chini.",
        ].join("\n")
      : [
          "Hello! I'm **Onus AI**, your Kenyan law study assistant.",
          "",
          "Here is what you can ask me:",
          "- **Concepts & Statutes:** e.g. *Explain Article 50 fair hearing* or *Explain duty of care in negligence*",
          "- **Problem Questions (IRAC):** paste any scenario from Contract, Tort, Constitutional Law, Criminal Law, Legal Systems, or SFL and ask me to advise the parties",
          "- **Case Briefs:** switch to *Case Brief* mode and name a case (e.g. *Donoghue v Stevenson* or *Muruatetu*)",
          "",
          "Type a topic, case, or problem question below to get started.",
        ].join("\n");
  }

  if (helpRe.test(norm)) {
    return isSw
      ? "Mimi ni **Onus AI**. Ninajibu maswali ya sheria kwa kutumia sheria na kesi zilizothibitishwa za Kenya. Chagua *Explain Simply*, *Exam Answer*, *Case Brief*, *Socratic*, au *Moot* na uulize swali lako."
      : "I'm **Onus AI**, a source-grounded Kenyan legal study assistant. Pick a mode (**Explain Simply**, **Exam Answer**, **Case Brief**, **Socratic**, or **Moot**) and ask about any Kenyan statute, case, or problem question.";
  }

  if (thanksRe.test(norm)) {
    return isSw
      ? "Karibu! Niulize swali lingine la sheria wakati wowote."
      : "You're welcome! Ask another legal question whenever you're ready.";
  }

  return null;
}

export function createAiService({
  repos,
  aiProvider,
  logger,
  retrieval = createRetrievalService({ repos, logger }),
  grader = createGradingService({ aiProvider, logger }),
  grounding = createGroundingService({ aiProvider, logger }),
  now = () => new Date(),
}) {
  const aiRepo = repos.ai;
  const studyRepo = repos.study;
  /** @type {Map<string, number>} */
  const inFlightQueries = new Map();

  /**
   * Reserve a daily quota slot synchronously before any async AI call so concurrent
   * parallel requests cannot race past the daily cap (OWASP API4 TOCTOU protection).
   *
   * @param {any} user
   * @returns {Promise<() => void>}
   */
  async function reserveDailyQuota(user) {
    if (user.role === "ADMIN" || !repos.adminConsole) return () => {};
    const reserved = (inFlightQueries.get(user.id) ?? 0) + 1;
    inFlightQueries.set(user.id, reserved);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      const cur = inFlightQueries.get(user.id) ?? 0;
      if (cur <= 1) inFlightQueries.delete(user.id);
      else inFlightQueries.set(user.id, cur - 1);
    };
    try {
      const [settings, usedToday] = await Promise.all([
        repos.adminConsole.getUsageSettings(),
        aiRepo.getUserQueriesToday(user.id),
      ]);
      const limit = resolveDailyTutorLimit(user, settings);
      if (limit !== null && usedToday + reserved > limit) {
        release();
        throw new AppError(
          429,
          "DAILY_LIMIT_REACHED",
          `You have reached your daily tutor query limit (${limit}). Upgrade or try again tomorrow.`,
        );
      }
      return release;
    } catch (err) {
      release();
      throw err;
    }
  }

  /**
   * Compute a lightweight deterministic fingerprint of the current legal_sources corpus
   * so cache entries automatically invalidate when sources are added or updated.
   * @param {any[]} allSources
   */
  function computeCorpusVersion(allSources) {
    const sig = (allSources ?? [])
      .map(
        (s) =>
          `${s.id}:${s.lastCheckedAt ?? ""}:${s.reviewStatus ?? "verified"}:${s.treatmentStatus ?? ""}`,
      )
      .sort()
      .join("|");
    return createHash("sha256").update(sig).digest("hex").slice(0, 16);
  }

  /**
   * Compute a deterministic hash of the recent conversation turns (empty string on first turn).
   * @param {Array<{ role: string, content: string }>} history
   */
  function computeHistoryHash(history) {
    if (!Array.isArray(history) || history.length === 0) return "";
    return createHash("sha256")
      .update(JSON.stringify(history.map((m) => [m.role, String(m.content ?? "").slice(0, 400)])))
      .digest("hex")
      .slice(0, 16);
  }

  /**
   * Shared problem-question pipeline:
   * 1) Merged fact extraction + issue spotting (`analyzeProblemQuestion`) ->
   * 2) Retrieve per-issue via study_topics doctrine tag + keyword fallback ->
   * 3) Bulk-hydrate full `case_briefs` via `findBriefsByIds` ->
   * 4) Draft JSON IRAC -> 5) Deterministic completeness + Critic pass (max 1 retry).
   */
  async function executeProblemPipeline({
    question,
    unitId,
    mode,
    language,
    allSources,
    allTopics,
    studyLevel = null,
    planTier = "free",
    reviewerNote = null,
    logGaps = true,
    totalBudgetMs = 68_000,
    onStage = () => {},
  }) {
    const deadlineMs = Date.now() + totalBudgetMs;
    let facts;
    let spottedIssues;
    onStage("analysing");
    if (typeof aiProvider.analyzeProblemQuestion === "function") {
      const analyzed = await aiProvider.analyzeProblemQuestion(question, allTopics, unitId, {
        deadlineMs,
      });
      facts = analyzed?.facts ?? { parties: [], dates: [], amounts: [], events: [] };
      spottedIssues = Array.isArray(analyzed?.issues) ? analyzed.issues : [];
    } else {
      facts = await aiProvider.extractFacts(question, { deadlineMs });
      const spotted = await aiProvider.spotIssues(question, facts, allTopics, unitId, {
        deadlineMs,
      });
      spottedIssues = Array.isArray(spotted?.issues) ? spotted.issues : [];
    }

    ({ facts, issues: spottedIssues } = sanitizeProblemAnalysis(facts, spottedIssues));
    onStage(
      "researching",
      spottedIssues.length
        ? `Found ${spottedIssues.length} issue${spottedIssues.length === 1 ? "" : "s"}`
        : undefined,
    );

    const mergedMap = new Map();
    const issuesWithDirect = [];
    let primaryTopic = null;

    for (const iss of spottedIssues) {
      const tagTopic = findTopicByDoctrineTag(iss, unitId, allTopics);
      let issSources = [];
      if (tagTopic) {
        if (!primaryTopic) primaryTopic = tagTopic;
        issSources = (tagTopic.sourceIds ?? [])
          .map((id) => allSources.find((s) => s.id === id))
          .filter(Boolean);
      }
      if (issSources.length === 0) {
        const queryStr = `${String(iss.doctrine_tag ?? "").replace(/_/g, " ")} ${iss.issue ?? ""} ${(iss.query_terms ?? []).join(" ")}`;
        const res = await retrieval.retrieve({
          question: queryStr,
          unitId,
          allSources,
          allTopics,
          mode,
        });
        if (!primaryTopic && res.topic) primaryTopic = res.topic;
        issSources = res.sources;
        if (
          unitId &&
          unitId !== "all" &&
          findCoveringSourcesForIssue(iss, issSources).length === 0
        ) {
          const crossRes = await retrieval.retrieve({
            question: queryStr,
            unitId: "all",
            allSources,
            allTopics,
            mode,
          });
          if (crossRes.sources?.length) {
            const seenIds = new Set(issSources.map((s) => s.id));
            issSources = [...issSources, ...crossRes.sources.filter((s) => !seenIds.has(s.id))];
          }
        }
      } else {
        // The topic tag gives the core authorities; a free-text pass also finds neighbours
        // (e.g. Routledge v Grant for a revocation-before-deadline issue). They join the pool
        // and are only allowed for this issue if they are relevant to it.
        const queryStr = `${String(iss.doctrine_tag ?? "").replace(/_/g, " ")} ${iss.issue ?? ""} ${(iss.query_terms ?? []).join(" ")}`;
        const queries = [queryStr];
        const styled = reportStyleQuery(iss);
        if (styled) queries.push(styled);
        for (const q of queries) {
          const res = await retrieval.retrieve({
            question: q,
            unitId,
            allSources,
            allTopics,
            mode,
          });
          for (const s of (res.sources ?? []).slice(0, 3)) {
            if (!mergedMap.has(s.id)) mergedMap.set(s.id, s);
          }
        }
      }
      for (const s of issSources) {
        if (!mergedMap.has(s.id)) mergedMap.set(s.id, s);
      }
      issuesWithDirect.push({ iss, issSources });
    }

    // Facts that point to a doctrine the issue spotter skipped (e.g. a counter-offer). Kept only
    // when the corpus has a source for it, and capped so the answer stays focused.
    const supplementary = detectSupplementaryIssues(question, spottedIssues).slice(0, 2);
    for (const sup of supplementary) {
      const res = await retrieval.retrieve({
        question: sup.query,
        unitId,
        allSources,
        allTopics,
        mode,
      });
      if (!res.sources.length) continue;
      for (const s of res.sources.slice(0, 2)) {
        if (!mergedMap.has(s.id)) mergedMap.set(s.id, s);
      }
      issuesWithDirect.push({
        iss: {
          party: spottedIssues[0]?.party ?? "Claimant",
          doctrine_tag: sup.doctrine_tag,
          doctrine_name: sup.doctrine_name,
          issue: sup.issue,
          query_terms: [],
          supplementary: true,
        },
        issSources: res.sources.slice(0, 2),
      });
    }

    // A spotted issue the facts clearly raise but that found no sources: try the doctrine's own query.
    for (const { entry, query } of issuesNeedingBoost(question, issuesWithDirect)) {
      const res = await retrieval.retrieve({
        question: query,
        unitId,
        allSources,
        allTopics,
        mode,
      });
      const picked = (res.sources ?? []).slice(0, 2);
      if (!picked.length) continue;
      entry.issSources = picked;
      for (const s of picked) if (!mergedMap.has(s.id)) mergedMap.set(s.id, s);
    }

    // Citation-graph expansion: authorities one citation away from the retrieved cases.
    let neighbourIds = new Set();
    const preCaseIds = [...mergedMap.values()].filter((s) => s.type === "case").map((s) => s.id);
    if (preCaseIds.length > 0 && typeof studyRepo.findBriefsByIds === "function") {
      const preBriefs = await studyRepo.findBriefsByIds(preCaseIds).catch(() => []);
      for (const b of preBriefs) {
        for (const id of [...(b.citedAuthorities ?? []), ...(b.citedBy ?? [])])
          neighbourIds.add(id);
      }
      const extra = pickGraphNeighbours({
        briefs: preBriefs,
        allSources,
        haveIds: new Set(mergedMap.keys()),
        issues: issuesWithDirect.map((x) => x.iss),
      });
      for (const s of extra) mergedMap.set(s.id, s);
    }

    const sources = [...mergedMap.values()].map((s, idx) => ({ ...s, index: idx + 1 }));
    const indexedById = new Map(sources.map((s) => [s.id, s]));

    // Hydrate full case briefs in bulk so IRAC Application can distinguish precedent facts
    const caseSourceIds = sources.filter((s) => s.type === "case").map((s) => s.id);
    const hydratedBriefs =
      caseSourceIds.length > 0 && typeof studyRepo.findBriefsByIds === "function"
        ? await studyRepo.findBriefsByIds(caseSourceIds).catch((err) => {
            logger.warn({ err }, "Bulk case brief hydration failed");
            return [];
          })
        : [];

    const issuesWithCoverage = [];
    const uncoveredIssues = [];
    for (const { iss, issSources } of issuesWithDirect) {
      const indexedIssSources = issSources.map((s) => indexedById.get(s.id) ?? s);
      let covering = findCoveringSourcesForIssue(iss, indexedIssSources);
      if (covering.length === 0 && sources.length > 0) {
        covering = findCoveringSourcesForIssue(iss, sources);
      }
      const covered = covering.length > 0;
      if (!covered) {
        uncoveredIssues.push(iss.doctrine_tag);
        if (logGaps && typeof aiRepo.logCorpusGap === "function") {
          await aiRepo
            .logCorpusGap({ query: question, issueTag: iss.doctrine_tag, unitId })
            .catch((err) => logger.warn({ err }, "Failed to log corpus gap"));
        }
      }
      const related = relatedSourcesForIssue({
        issue: iss,
        coveringIds: new Set(covering.map((c) => c.id)),
        pool: sources,
        neighbourIds,
      });
      issuesWithCoverage.push({
        ...iss,
        covered,
        coveringSources: covering,
        relatedSources: related,
      });
    }

    onStage("drafting");
    logger.info?.(
      {
        issues: issuesWithCoverage.map((i) => ({
          tag: i.doctrine_tag,
          party: i.party,
          covered: i.covered,
          covering: (i.coveringSources ?? []).map((c) => c.id),
        })),
        parties: (facts?.parties ?? []).map((p) => `${p.name}:${p.role}`),
        sourceCount: sources.length,
      },
      "Problem pipeline coverage",
    );
    let draft = await aiProvider.generateProblemAnswer({
      question,
      unitId,
      language,
      facts,
      issuesWithCoverage,
      sources,
      briefs: hydratedBriefs,
      studyLevel,
      criticFeedback: reviewerNote ?? undefined,
      deadlineMs: Math.max(Date.now() + 5000, deadlineMs - 14_000),
    });
    let generationCompleted = draft?._generationCompleted !== false && !draft?.isFallback;
    let completeness = runCompletenessCheck({
      facts,
      spottedIssues,
      draft,
      sources,
      issuesWithCoverage,
    });
    onStage("checking");
    let critic =
      generationCompleted && deadlineMs - Date.now() > 4000
        ? await aiProvider.verifyProblemDraft({ question, facts, sources, draft, deadlineMs, planTier })
        : {
            passed: false,
            criticCompleted: false,
            problems: ["AI generation unavailable or time budget reached."],
            feedback: "",
            unverifiedFilteredCount: 0,
          };
    let criticCompleted = Boolean(generationCompleted && critic?.criticCompleted !== false);
    let totalUnverifiedFiltered = critic.unverifiedFilteredCount ?? 0;

    if (
      generationCompleted &&
      (!completeness.passed || !critic.passed) &&
      deadlineMs - Date.now() > 20_000
    ) {
      const feedback = [
        reviewerNote,
        ...completeness.problems,
        critic.feedback || critic.problems?.join(" "),
      ]
        .filter(Boolean)
        .join(" ");
      onStage("revising");
      const retryDraft = await aiProvider.generateProblemAnswer({
        question,
        unitId,
        language,
        facts,
        issuesWithCoverage,
        sources,
        briefs: hydratedBriefs,
        studyLevel,
        criticFeedback: feedback,
        deadlineMs: Math.max(Date.now() + 5000, deadlineMs - 10_000),
      });
      if (retryDraft?._generationCompleted !== false && !retryDraft?.isFallback) {
        draft = retryDraft;
        completeness = runCompletenessCheck({
          facts,
          spottedIssues,
          draft,
          sources,
          issuesWithCoverage,
        });
        critic =
          deadlineMs - Date.now() > 3000
            ? await aiProvider.verifyProblemDraft({ question, facts, sources, draft, deadlineMs, planTier })
            : {
                passed: false,
                criticCompleted: false,
                problems: ["Time budget reached before critic re-check."],
                feedback: "",
                unverifiedFilteredCount: 0,
              };
        criticCompleted = Boolean(critic?.criticCompleted !== false);
        totalUnverifiedFiltered += critic.unverifiedFilteredCount ?? 0;
      } else {
        // A failed retry must not discard a completed draft.
        logger.warn(
          { question: String(question).slice(0, 120) },
          "Problem answer retry did not complete; keeping the first draft",
        );
      }
    } else if (generationCompleted) {
      runDeterministicCriticChecks({ facts, sources, draft });
    }

    const passedAll =
      generationCompleted && criticCompleted && completeness.passed && critic.passed;
    const allGaps = [
      ...uncoveredIssues,
      ...(!generationCompleted ? ["ai_unavailable_source_summary_only"] : []),
      ...(generationCompleted && !criticCompleted ? ["critic_not_run"] : []),
      ...(!completeness.passed ? completeness.problems : []),
      ...(criticCompleted && !critic.passed ? (critic.problems ?? ["Critic check failed"]) : []),
    ];

    return {
      facts,
      primaryTopic,
      sources,
      draft,
      completeness,
      critic,
      generationCompleted,
      criticCompleted,
      passedAll,
      uncoveredIssues,
      allGaps,
      totalUnverifiedFiltered,
    };
  }

  /**
   * Run the claim-level grounding check and fold the result into the verification object.
   * Never throws: a failed check leaves the answer as generated.
   * @param {{ contentMarkdown: string, verification: any }} generated
   * @param {any[]} sources
   * @param {string} mode
   */
  async function applyClaimCheck(generated, sources, mode) {
    try {
      const check = await grounding.checkClaims({
        markdown: generated.contentMarkdown,
        sources,
        mode,
      });
      if (!check.claimsChecked && !check.unsupportedClaims) return generated;
      const verification = {
        ...generated.verification,
        claimCheck: {
          claimsChecked: check.claimsChecked,
          weakClaims: check.weakClaims,
          judged: check.judged,
        },
        unsupportedClaims: check.unsupportedClaims,
      };
      if (check.unsupportedClaims > 0) {
        verification.verificationStage = "partial";
        verification.note =
          `${verification.note ?? ""} ${check.unsupportedClaims} statement(s) could not be matched to the cited source and are marked (unverified).`.trim();
      }
      return { ...generated, contentMarkdown: check.markdown, verification };
    } catch (err) {
      logger.warn({ err }, "Claim-level grounding check failed");
      return generated;
    }
  }

  async function askTutorInner(user, input, emit, options = {}) {
    let existingChat = null;
    if (input.chatId) {
      existingChat = await aiRepo.findChat(input.chatId, user.id);
      if (!existingChat) throw notFound("This study session was not found.");
    }

    const [allSources, allTopics] = await Promise.all([
      studyRepo.listSources(),
      studyRepo.listTopics(),
    ]);

    const language =
      input.language ?? (String(user.language ?? "EN").toLowerCase() === "sw" ? "sw" : "en");
    const startedMs = Date.now();
    const attachment = options.attachment ? await parseTutorAttachment(options.attachment) : null;
    const displayQuestion = attachment
      ? `${input.question}\n\n[Attached: ${attachment.filename}]`
      : input.question;

    const greetingReply = !attachment ? matchConversationalGreeting(input.question, language) : null;
    if (greetingReply) {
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
        contentMarkdown: greetingReply,
        sources: [],
        verification: {
          verificationStage: "verified",
          citationsVerified: true,
          reasoningCheck: "not_run",
          verifiedCount: 0,
          unverifiedFilteredCount: 0,
          reviewStatus: "reviewed",
          reviewedBy: "Onus AI",
          note: "Conversational greeting — no legal authority lookup required.",
        },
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
      return { chatId, userMessage, assistantMessage };
    }

    const prevAssistant = existingChat
      ? [...existingChat.messages].reverse().find((m) => m.role === "assistant")
      : null;
    const prevWasConversational = Boolean(
      prevAssistant &&
        (prevAssistant.sources?.length ?? 0) === 0 &&
        prevAssistant.verification?.verificationStage === "verified",
    );

    if (!attachment && isConversationalOrMetaQuestion(input.question, input.mode, prevWasConversational)) {
      const creditDeduction = options.creditDeduction;
      if (creditDeduction?.deferred) {
        const { ok, user: updatedUser } = await creditDeduction.deduct();
        if (!ok) {
          const err = new AppError(402, "INSUFFICIENT_CREDITS", "Insufficient study credits.");
          err.payload = buildInsufficientCreditsPayload(updatedUser ?? user, creditDeduction.cost);
          throw err;
        }
      }
      const releaseQuota = creditDeduction ? () => {} : await reserveDailyQuota(user);
      try {
        emit({ type: "status", data: { stage: "writing" } });
        const convoHistory = existingChat
          ? existingChat.messages.slice(-4).map((m) => ({ role: m.role, content: m.contentMarkdown }))
          : [];
        const convo =
          typeof aiProvider.generateConversationalReply === "function"
            ? await aiProvider.generateConversationalReply({
                question: input.question,
                language,
                history: convoHistory,
                onDelta: (chunk) => emit({ type: "delta", data: { text: chunk } }),
              })
            : {
                contentMarkdown:
                  "I'm **Onus AI**, a source-grounded Kenyan law study assistant. Ask me about any Kenyan statute, case, or problem question and I'll ground my answer in verified sources.",
              };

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
          contentMarkdown: convo.contentMarkdown,
          sources: [],
          verification: {
            verificationStage: "verified",
            citationsVerified: true,
            reasoningCheck: "not_run",
            verifiedCount: 0,
            unverifiedFilteredCount: 0,
            reviewStatus: "reviewed",
            reviewedBy: "Onus AI",
            note: "General conversation — no legal authority lookup required.",
          },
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
        await aiRepo
          .recordQueryUsage({ userId: user.id, cached: false, spendKes: 0 })
          .catch((err) => logger.warn({ err }, "Usage counter update failed"));
        return { chatId, userMessage, assistantMessage };
      } finally {
        releaseQuota();
      }
    }

    // 3. Check pre-written reviewed_answers by normalized question hash BEFORE quota or AI call
    if (typeof aiRepo.findReviewedAnswerByHash === "function") {
      let prewritten = await aiRepo
        .findReviewedAnswerByHash(hashQuestionText(input.question))
        .catch(() => null);
      if (!prewritten) {
        const stripped = input.question
          .replace(/^Explain the law behind this problem question:\s*[^.]+\.\s*/i, "")
          .trim();
        if (stripped && stripped !== input.question.trim()) {
          prewritten = await aiRepo
            .findReviewedAnswerByHash(hashQuestionText(stripped))
            .catch(() => null);
        }
      }
      if (prewritten && prewritten.status === "approved") {
        if (typeof repos.platformUsage?.incrementCachedHits === "function") {
          repos.platformUsage.incrementCachedHits(1).catch(() => undefined);
        }
        const sourceById = new Map(allSources.map((s) => [s.id, s]));
        const resolvedSources = (prewritten.sources ?? [])
          .map((idOrObj) => (typeof idOrObj === "string" ? sourceById.get(idOrObj) : idOrObj))
          .filter(Boolean)
          .map((s, idx) => ({ ...s, index: idx + 1 }));

        const contentMarkdown = prewritten.correctedAnswerMarkdown || prewritten.answerMarkdown;

        const verification = {
          verificationStage: "verified",
          citationsVerified: resolvedSources.length > 0,
          reasoningCheck: prewritten.reasoningCheck ?? "passed",
          verifiedCount: resolvedSources.length,
          unverifiedFilteredCount: 0,
          reviewStatus: "reviewed",
          reviewedBy: prewritten.approvedBy ?? "Corpus Reviewer",
          note: `Pre-written answer reviewed by ${prewritten.approvedBy ?? "Corpus Reviewer"}.`,
        };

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
          contentMarkdown,
          sources: resolvedSources,
          verification,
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

        await aiRepo
          .recordEvaluation({
            chatId,
            messageId: assistantMessage.id,
            userId: user.id,
            provider: "reviewed_answers",
            modelName: prewritten.modelUsed ?? "prewritten",
            unitId: input.unitId,
            mode: input.mode,
            sourceIds: resolvedSources.map((s) => s.id),
            verificationStatus: verification.verificationStage ?? verification.status,
            latencyMs: Math.max(1, Date.now() - startedMs),
          })
          .catch((err) => logger.warn({ err }, "AI eval record failed"));

        return { chatId, userMessage, assistantMessage };
      }
    }

    const creditDeduction = options.creditDeduction;
    const releaseQuota = creditDeduction ? () => {} : await reserveDailyQuota(user);
    try {

    const lastAssistant = existingChat
      ? [...existingChat.messages].reverse().find((m) => m.role === "assistant")
      : null;
    const conversationHistory = existingChat
      ? existingChat.messages.slice(-6).map((m) => ({ role: m.role, content: m.contentMarkdown }))
      : [];
    const historyHash = computeHistoryHash(conversationHistory);
    const corpusVersion = computeCorpusVersion(allSources);
    const studyLevel = user.studyLevel ?? null;

    const problemMode = !attachment && isProblemQuestion(input.question, input.mode);
    let activeModel =
      typeof aiProvider.resolveModel === "function"
        ? aiProvider.resolveModel(input.mode, problemMode)
        : aiProvider.modelName;
    /** @type {"simple" | "standard" | "complex"} */
    let difficulty = "standard";

    let topic = null;
    let effectiveUnitId = input.unitId;
    let sources = [];
    let courseNotes = [];
    let generated = null;
    let cachedHit = null;

    if (
      problemMode &&
      (typeof aiProvider.analyzeProblemQuestion === "function" ||
        typeof aiProvider.extractFacts === "function")
    ) {
      const normalizedQuestion = input.question.trim().toLowerCase().replace(/\s+/g, " ");
      const cacheKey = createHash("sha256")
        .update(
          JSON.stringify({
            promptVersion: PROMPT_VERSION,
            pipelineVersion: PIPELINE_VERSION,
            unitId: input.unitId,
            mode: input.mode,
            language,
            studyLevel,
            question: normalizedQuestion,
            historyHash,
            corpusVersion,
            provider: aiProvider.providerName,
            model: activeModel,
          }),
        )
        .digest("hex");

      // Check ai_answer_cache BEFORE running the multi-step problem pipeline
      if (typeof aiRepo.findCachedAnswer === "function") {
        cachedHit = await aiRepo.findCachedAnswer(cacheKey).catch((err) => {
          logger.warn({ err }, "AI answer cache lookup failed");
          return null;
        });
      }

      if (cachedHit) {
        if (typeof repos.platformUsage?.incrementCachedHits === "function") {
          repos.platformUsage.incrementCachedHits(1).catch(() => undefined);
        }
        const cachedIds = Array.isArray(cachedHit.verification?.cachedSourceIds)
          ? cachedHit.verification.cachedSourceIds
          : [];
        const sourceById = new Map(allSources.map((s) => [s.id, s]));
        sources = cachedIds
          .map((id) => sourceById.get(id))
          .filter(Boolean)
          .map((s, idx) => ({ ...s, index: idx + 1 }));
        if (sources.length === 0) {
          const fallbackRetrieved = await retrieval.retrieve({
            question: input.question,
            unitId: input.unitId,
            allSources,
            allTopics,
            lastTopicId: lastAssistant?.topicId ?? null,
            mode: input.mode,
            history: conversationHistory,
          });
          sources = fallbackRetrieved.sources;
          topic = fallbackRetrieved.topic;
        }
        generated = cachedHit;
      } else {
        if (creditDeduction?.deferred) {
          const { ok, user: updatedUser } = await creditDeduction.deduct();
          if (!ok) {
            const err = new AppError(402, "INSUFFICIENT_CREDITS", "Insufficient study credits.");
            err.payload = buildInsufficientCreditsPayload(updatedUser ?? user, creditDeduction.cost);
            throw err;
          }
        }
        const pipe = await executeProblemPipeline({
          question: input.question,
          unitId: input.unitId,
          planTier: user.planTier ?? user.subscriptionTier ?? "free",
          mode: input.mode,
          language,
          allSources,
          allTopics,
          studyLevel,
          logGaps: true,
          onStage: (stage, detail) =>
            emit({ type: "status", data: { stage, ...(detail ? { detail } : {}) } }),
        });
        topic = pipe.primaryTopic;
        const citedSectionIds = new Set(
          (pipe.draft?.sections ?? []).flatMap((sec) => [
            ...(Array.isArray(sec?.authority_ids) ? sec.authority_ids : []),
            ...(Array.isArray(sec?.case_authorities)
              ? sec.case_authorities.map((ca) => ca?.authority_id).filter(Boolean)
              : []),
          ]),
        );
        sources =
          citedSectionIds.size > 0
            ? pipe.sources
                .filter((s) => citedSectionIds.has(s.id))
                .map((s, idx) => ({ ...s, index: idx + 1 }))
            : pipe.sources;

        const contentMarkdown = renderProblemDraftToMarkdown(pipe.draft, sources);
        const forwardCiteCheck = verifyAllCitationsAgainstSources(contentMarkdown, sources);
        const hasGaps = pipe.uncoveredIssues.length > 0;
        const hasPendingReviewSources = sources.some((s) => s.reviewStatus === "pending_review");
        const citationsVerified =
          sources.length > 0 && !hasPendingReviewSources && forwardCiteCheck.passed;
        const reasoningCheck =
          !pipe.generationCompleted || !pipe.criticCompleted
            ? "not_run"
            : pipe.passedAll && forwardCiteCheck.passed
              ? "passed"
              : "partial";
        const verificationStage =
          !pipe.passedAll || hasGaps || !forwardCiteCheck.passed ? "partial" : "verified";
        const isFallback = !pipe.generationCompleted;
        if (isFallback && creditDeduction?.refund) {
          await creditDeduction.refund().catch(() => undefined);
        }
        const totalUnverified = pipe.totalUnverifiedFiltered + forwardCiteCheck.unverifiedCount;

        if (!pipe.passedAll && pipe.allGaps?.length) {
          logger?.info?.(
            { unitId: effectiveUnitId, gaps: pipe.allGaps },
            "Problem pipeline reasoning check partial",
          );
        }

        const verification = {
          verificationStage,
          citationsVerified,
          hasPendingReviewSources,
          reasoningCheck,
          verifiedCount: sources.length,
          unverifiedFilteredCount: totalUnverified,
          reviewStatus: isFallback ? "beta" : "unreviewed",
          ...(isFallback ? { betaNotice: "Beta: verify with your lecturer" } : {}),
          uncoveredIssues: pipe.uncoveredIssues,
          cachedSourceIds: sources.map((s) => s.id),
          note: isFallback
            ? "AI unavailable: showing a source summary only."
            : !pipe.criticCompleted
              ? "Reasoning check was not run — verify the cited authorities with your lecturer."
              : !forwardCiteCheck.passed
                ? "Some cited authorities could not be matched to the verified corpus — verify them with your lecturer."
                : !pipe.passedAll
                  ? "Could not fully verify every step of this reasoning — double-check the cited authorities and facts with your lecturer."
                  : hasGaps
                    ? `Citations ${citationsVerified ? "verified" : "pending review"} (${sources.length} sources); ${pipe.uncoveredIssues.length} issue(s) not covered by the verified corpus yet.`
                    : `Reasoning check passed across ${sources.length} source(s)${hasPendingReviewSources ? " (includes Beta sources pending manual review)" : ""}.`,
        };

        generated = { contentMarkdown, verification, draft: pipe.draft, facts: pipe.facts };

        if (
          sources.length > 0 &&
          pipe.generationCompleted &&
          pipe.criticCompleted &&
          reasoningCheck === "passed" &&
          !hasGaps &&
          typeof aiRepo.saveCachedAnswer === "function"
        ) {
          aiRepo
            .saveCachedAnswer({
              cacheKey,
              unitId: input.unitId,
              mode: input.mode,
              language,
              provider: aiProvider.providerName,
              modelName: activeModel,
              contentMarkdown: generated.contentMarkdown,
              verification: generated.verification,
            })
            .catch((err) => logger.warn({ err }, "AI answer cache write failed"));
        }
      }
    } else {
      let retrievalQuestion = input.question;
      if (attachment?.kind === "pdf") {
        retrievalQuestion = `${input.question}\n${attachment.text.slice(0, 800)}`.trim();
      } else if (
        attachment?.kind === "image" &&
        typeof aiProvider.extractTextFromImage === "function"
      ) {
        emit({ type: "status", data: { stage: "reading_attachment" } });
        const extractedImageText = await aiProvider.extractTextFromImage(
          attachment.dataUrl,
          input.question,
          { signal: options.signal },
        );
        if (extractedImageText) {
          retrievalQuestion = `${input.question}\n${extractedImageText}`.trim();
        }
      }
      emit({ type: "status", data: { stage: "searching" } });
      const retrieved = await retrieval.retrieve({
        question: retrievalQuestion,
        unitId: input.unitId,
        allSources,
        allTopics,
        lastTopicId: lastAssistant?.topicId ?? null,
        mode: input.mode,
        history: conversationHistory,
      });
      topic = retrieved.topic;
      sources = retrieved.sources;
      const isBareFollowup =
        LEGAL_FOLLOWUP_GUARD.test(input.question) &&
        !CASE_OR_STATUTE_GUARD.test(input.question) &&
        String(input.question ?? "").trim().length <= 140;
      const lastGrounded = existingChat
        ? [...existingChat.messages]
            .reverse()
            .find((m) => m.role === "assistant" && Array.isArray(m.sources) && m.sources.length > 0)
        : null;
      const targetUnit =
        input.unitId && input.unitId !== "all" ? input.unitId : lastGrounded?.unitId;
      const hasInUnitHit =
        !targetUnit ||
        targetUnit === "all" ||
        sources.some((s) => s.unitId === targetUnit);
      if (isBareFollowup && lastGrounded && (sources.length === 0 || !hasInUnitHit)) {
        const sourceById = new Map(allSources.map((s) => [s.id, s]));
        sources = lastGrounded.sources
          .map((s) => sourceById.get(s.id) ?? s)
          .filter(Boolean)
          .map((s, idx) => ({ ...s, index: idx + 1 }));
        if (lastGrounded.unitId && lastGrounded.unitId !== "all") {
          effectiveUnitId = lastGrounded.unitId;
        }
      }
      if ((!input.unitId || input.unitId === "all") && retrieved.detectedUnitId) {
        effectiveUnitId = retrieved.detectedUnitId;
      } else if (
        retrieved.detectedUnitId &&
        sources.length > 0 &&
        retrieved.detectedUnitId !== input.unitId
      ) {
        effectiveUnitId = retrieved.detectedUnitId;
      }

      const coverage = ensureEntityCoverage({
        question: input.question,
        sources,
        allSources,
      });
      sources = coverage.sources;
      if (
        (!input.unitId || input.unitId === "all") &&
        (coverage.entities.chapters.length > 0 || coverage.entities.articles.length > 0) &&
        sources.some((s) => s.unitId === "constitutional")
      ) {
        effectiveUnitId = "constitutional";
      }

      const brief =
        sources[0] &&
        (input.mode === "case_brief" || sources[0].type === "case") &&
        typeof studyRepo.findBriefById === "function"
          ? await studyRepo.findBriefById(sources[0].id)
          : null;

      // Retrieve matching excerpts from uploaded lecturer/course PDF notes BEFORE generation
      // so Onus can draw on newly uploaded daily notes alongside the verified corpus.
      try {
        const preferredUnitId =
          input.unitId && input.unitId !== "all" ? input.unitId : effectiveUnitId;
        const studyUnit =
          preferredUnitId &&
          preferredUnitId !== "all" &&
          typeof studyRepo?.findUnitById === "function"
            ? await studyRepo.findUnitById(preferredUnitId)
            : null;
        courseNotes = await retrieveCourseNotes({
          lecturerRepo: repos.lecturer,
          studyUnit,
          question: input.question,
          max: 6,
          fallbackAllUnits: !input.unitId || input.unitId === "all",
        });
      } catch (err) {
        logger.warn({ err }, "Course notes lookup failed");
      }

      // If the student explicitly chose a unit AND uploaded course notes for that unit matched,
      // never pollute the answer with cross-unit legal_sources from a different unit (e.g. SFL
      // "Feminist Legal Theory" matching "theory" on a Contract "will theory" query).
      if (input.unitId && input.unitId !== "all" && courseNotes.length > 0) {
        const inUnitSources = sources.filter((s) => s.unitId === input.unitId);
        if (inUnitSources.length !== sources.length) {
          sources = inUnitSources.map((s, idx) => ({ ...s, index: idx + 1 }));
          effectiveUnitId = input.unitId;
        }
      }

      const lecturerMaterials = courseNotes.map(
        (n) =>
          `${n.title}${n.lectureDate ? ` (${n.lectureDate})` : ""}${n.page ? `, p. ${n.page}` : ""}:\n${n.text}`,
      );

      // Route by difficulty before the cache key, because the key includes the model.
      difficulty = classifyDifficulty({
        question: input.question,
        mode: input.mode,
        problemMode: false,
        sourcesCount: sources.length + courseNotes.length,
      });
      if (typeof aiProvider.resolveModel === "function") {
        activeModel = aiProvider.resolveModel(input.mode, false, difficulty);
      }

      const sortedSourceIds = sources.map((s) => s.id).sort();
      const sortedNoteIds = courseNotes.map((n) => n.id).sort();
      const normalizedQuestion = input.question.trim().toLowerCase().replace(/\s+/g, " ");
      const cacheKey = createHash("sha256")
        .update(
          JSON.stringify({
            promptVersion: PROMPT_VERSION,
            pipelineVersion: PIPELINE_VERSION,
            unitId: input.unitId,
            mode: input.mode,
            language,
            studyLevel,
            question: normalizedQuestion,
            sourceIds: sortedSourceIds,
            noteIds: sortedNoteIds,
            topicId: lastAssistant?.topicId ?? null,
            historyHash,
            corpusVersion,
            provider: aiProvider.providerName,
            model: activeModel,
          }),
        )
        .digest("hex");

      if (!attachment && (sources.length > 0 || courseNotes.length > 0) && typeof aiRepo.findCachedAnswer === "function") {
        cachedHit = await aiRepo.findCachedAnswer(cacheKey).catch((err) => {
          logger.warn({ err }, "AI answer cache lookup failed");
          return null;
        });
      }

      if (cachedHit) {
        if (typeof repos.platformUsage?.incrementCachedHits === "function") {
          repos.platformUsage.incrementCachedHits(1).catch(() => undefined);
        }
      } else if (creditDeduction?.deferred && (sources.length > 0 || courseNotes.length > 0 || !input.sources?.length)) {
        const { ok, user: updatedUser } = await creditDeduction.deduct();
        if (!ok) {
          const err = new AppError(402, "INSUFFICIENT_CREDITS", "Insufficient study credits.");
          err.payload = buildInsufficientCreditsPayload(updatedUser ?? user, creditDeduction.cost);
          throw err;
        }
      }

      if (!cachedHit) emit({ type: "status", data: { stage: "writing" } });
      generated =
        cachedHit ??
        (await aiProvider.generateTutorAnswer({
          question: input.question,
          unitId: input.unitId,
          mode: input.mode,
          language,
          sources,
          topic,
          brief,
          lecturerMaterials,
          attachment,
          coverageMissing: coverage.missing,
          conversationHistory,
          studyLevel,
          difficulty,
          lastTopicId: lastAssistant?.topicId,
          lastMode: lastAssistant?.mode,
          signal: options.signal,
          onDelta: (text) => emit({ type: "delta", data: { text } }),
        }));

      if (!cachedHit && (generated?.isFallback || generated?.highTrafficFallback) && creditDeduction?.refund) {
        await creditDeduction.refund().catch(() => undefined);
      }

      if (!cachedHit && generated.verification?.reviewStatus !== "beta") {
        emit({ type: "status", data: { stage: "checking" } });
        generated = await applyClaimCheck(generated, sources, input.mode);
      }

      const isGeneralReference =
        /General legal reference/i.test(generated.verification?.note ?? "") ||
        /General legal reference/i.test(generated.contentMarkdown ?? "");

      if (sources.length > 0 && generated.contentMarkdown) {
        const normalizeText = (text) =>
          String(text ?? "")
            .toLowerCase()
            .replace(/[()[\].,;:'"`]/g, " ")
            .replace(/\s+/g, " ")
            .trim();
        const bodyLower = generated.contentMarkdown.toLowerCase();
        const bodyNorm = normalizeText(generated.contentMarkdown);
        const citedIds = new Set(
          (Array.isArray(generated.citations) ? generated.citations : [])
            .map((c) => (typeof c === "string" ? c : c?.sourceId ?? c?.id))
            .filter(Boolean),
        );
        // When the model echoes virtually every retrieved source ID in metadata,
        // treat `citations` as non-selective and filter by actual prose mentions.
        const selectiveCitations =
          citedIds.size > 0 &&
          !(sources.length > 2 && citedIds.size >= sources.length - 1);

        const mentionedInProse = (s) => {
          const short = String(s.shortLabel ?? "").trim().toLowerCase();
          if (short.length >= 4 && bodyLower.includes(short)) return true;
          const shortNoYear = normalizeText(
            String(s.shortLabel ?? "").replace(/\s*[\[(]\d{4}[\])]\s*/g, " "),
          );
          if (shortNoYear.length >= 4 && bodyNorm.includes(shortNoYear)) return true;
          const cit = String(s.citation ?? "").trim().toLowerCase();
          if (cit.length >= 5 && bodyLower.includes(cit)) return true;
          const titleStr = String(s.title ?? "");
          const lead = titleStr
            .split(/\s+v\.?\s+|\s+vs\.?\s+|—|:/i)[0]
            .replace(/\s*&\s*\d+\s*others?/i, "")
            .trim()
            .toLowerCase();
          if (lead.length >= 5 && bodyLower.includes(lead)) return true;
          const parens = [...titleStr.matchAll(/\(([^)]{4,})\)/g)].map((m) =>
            normalizeText(m[1]),
          );
          return parens.some((p) => p.length >= 5 && bodyNorm.includes(p));
        };

        const used = sources.filter(
          (s) => (selectiveCitations && citedIds.has(s.id)) || mentionedInProse(s),
        );
        if (isGeneralReference) {
          sources = used;
        } else if (used.length > 0 && used.length < sources.length) {
          sources = used;
          if (generated.verification) {
            generated.verification.verifiedCount = used.length;
          }
        }
      }

      if (isGeneralReference) {
        if (sources.length === 0) {
          courseNotes = [];
        }
        if (generated.verification) {
          generated.verification.verifiedCount = sources.length;
          generated.verification.citationsVerified = false;
          generated.verification.verificationStage = "partial";
          generated.verification.note =
            sources.length > 0
              ? `Mixed grounding: ${sources.length} verified corpus source(s) cited alongside general legal reference for uncovered concepts.`
              : "General legal reference — not yet in Onus's verified Kenyan corpus.";
        }
        if (!cachedHit && typeof aiRepo.logCorpusGap === "function") {
          aiRepo
            .logCorpusGap({
              query: input.question,
              issueTag: "general_reference_gap",
              unitId: effectiveUnitId ?? input.unitId ?? null,
            })
            .catch(() => undefined);
        }
      }

      if (
        !cachedHit &&
        sources.length > 0 &&
        generated.verification?.reviewStatus !== "beta" &&
        (generated.verification?.verificationStage ?? generated.verification?.status) ===
          "verified" &&
        generated.verification?.reasoningCheck !== "partial" &&
        typeof aiRepo.saveCachedAnswer === "function"
      ) {
        aiRepo
          .saveCachedAnswer({
            cacheKey,
            unitId: input.unitId,
            mode: input.mode,
            language,
            provider: aiProvider.providerName,
            modelName: activeModel,
            contentMarkdown: generated.contentMarkdown,
            verification: generated.verification,
          })
          .catch((err) => logger.warn({ err }, "AI answer cache write failed"));
      }
    }

    const latencyMs = Math.max(1, Date.now() - startedMs);
    const verification = generated.verification;

    // For problem-pipeline turns (where courseNotes wasn't populated above), still look up matching course notes.
    const isGeneralRefResult = /General legal reference/i.test(
      verification?.note ?? generated.contentMarkdown ?? "",
    );
    if (courseNotes.length === 0 && !isGeneralRefResult) {
      try {
        const studyUnit =
          effectiveUnitId && effectiveUnitId !== "all" && typeof studyRepo?.findUnitById === "function"
            ? await studyRepo.findUnitById(effectiveUnitId)
            : null;
        courseNotes = await retrieveCourseNotes({
          lecturerRepo: repos.lecturer,
          studyUnit,
          question: input.question,
          fallbackAllUnits: true,
        });
      } catch (err) {
        logger.warn({ err }, "Course notes lookup failed");
      }
    }

    const ts = now().toISOString();
    const chatId = existingChat?.id ?? randomUUID();
    const userMessage = {
      id: randomUUID(),
      role: "user",
      contentMarkdown: displayQuestion,
      mode: input.mode,
      unitId: input.unitId,
      language,
      createdAt: ts,
    };
    const assistantMessage = {
      id: randomUUID(),
      role: "assistant",
      mode: input.mode,
      unitId: effectiveUnitId,
      language,
      createdAt: ts,
      contentMarkdown: generated.contentMarkdown,
      sources,
      verification,
      ...(courseNotes.length > 0 ? { courseNotes } : {}),
      ...(topic ? { topicId: topic.id } : {}),
    };

    await aiRepo.saveTutorTurn({
      chatId,
      isNew: !existingChat,
      userId: user.id,
      title: input.question.slice(0, 55),
      unitId: effectiveUnitId,
      userMessage,
      assistantMessage,
    });

    const isCached = Boolean(cachedHit);
    const isGroundedOnly = aiProvider.providerName === "grounded";
    const isFreeModel = /:free\b|\/free$/i.test(String(activeModel ?? ""));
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
          modelName: activeModel,
          unitId: input.unitId,
          mode: input.mode,
          sourceIds: sources.map((s) => s.id),
          verificationStatus: verification.verificationStage ?? verification.status,
          latencyMs,
        })
        .catch((err) => logger.warn({ err }, "AI eval record failed")),
    ]);

    return { chatId, userMessage, assistantMessage };
    } catch (err) {
      if (options.signal?.aborted && creditDeduction?.refund) {
        await creditDeduction.refund().catch(() => undefined);
      }
      throw err;
    } finally {
      releaseQuota();
    }
  }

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
    async askTutor(user, input, options = {}) {
      const emit = typeof options.onEvent === "function" ? options.onEvent : () => {};
      const result = await askTutorInner(user, input, emit, options);
      emit({ type: "final", data: result });
      return result;
    },

    /**
     * Streaming twin of askTutor. Deltas are only a live preview: the persisted, verified answer
     * arrives in the final event and replaces whatever was streamed.
     */
    askTutorStream(user, input, onEvent) {
      return this.askTutor(user, input, { onEvent });
    },

    /**
     * Generate (or redraft) a pre-written answer for a question-bank item using the real pipeline.
     *
     * @param {{
     *   questionId: string,
     *   questionText: string,
     *   unitId: string,
     *   mode?: string,
     *   reviewerNote?: string | null
     * }} input
     */
    async generateDraftForQuestion({
      questionId,
      questionText,
      unitId,
      mode = "exam_answer",
      reviewerNote = null,
    }) {
      const [allSources, allTopics] = await Promise.all([
        studyRepo.listSources(),
        studyRepo.listTopics(),
      ]);

      const problemMode = isProblemQuestion(questionText, mode);
      const modelUsed =
        typeof aiProvider.resolveModel === "function"
          ? aiProvider.resolveModel(mode, problemMode)
          : aiProvider.modelName;

      if (problemMode && typeof aiProvider.extractFacts === "function") {
        const pipe = await executeProblemPipeline({
          question: questionText,
          unitId,
          mode,
          language: "en",
          allSources,
          allTopics,
          reviewerNote,
          logGaps: false,
        });
        const answerMarkdown = renderProblemDraftToMarkdown(pipe.draft, pipe.sources);
        const reasoningCheck =
          !pipe.generationCompleted || !pipe.criticCompleted
            ? "not_run"
            : pipe.passedAll
              ? "passed"
              : "partial";
        const status =
          pipe.generationCompleted &&
          pipe.criticCompleted &&
          pipe.passedAll &&
          pipe.uncoveredIssues.length === 0 &&
          pipe.sources.length > 0
            ? "draft"
            : "held";

        return {
          questionId,
          answerMarkdown,
          sources: pipe.sources.map((s) => s.id),
          reasoningCheck,
          gaps: pipe.allGaps,
          status,
          modelUsed,
        };
      }

      const retrieved = await retrieval.retrieve({
        question: questionText,
        unitId,
        allSources,
        allTopics,
        mode,
      });
      const sources = retrieved.sources;
      if (!sources.length) {
        return {
          questionId,
          answerMarkdown: "Not covered by the verified corpus yet.",
          sources: [],
          reasoningCheck: "not_run",
          gaps: ["no_matching_sources"],
          status: "held",
          modelUsed,
        };
      }

      const brief =
        sources[0] &&
        (mode === "case_brief" || sources[0].type === "case") &&
        typeof studyRepo.findBriefById === "function"
          ? await studyRepo.findBriefById(sources[0].id)
          : null;

      const generated = await aiProvider.generateTutorAnswer({
        question: questionText,
        unitId,
        mode,
        language: "en",
        sources,
        topic: retrieved.topic,
        brief,
        reviewerNote: reviewerNote ?? undefined,
      });

      const ok =
        (generated.verification?.verificationStage ?? generated.verification?.status) ===
        "verified";
      return {
        questionId,
        answerMarkdown: generated.contentMarkdown,
        sources: sources.map((s) => s.id),
        reasoningCheck: generated.verification?.reasoningCheck ?? "not_run",
        gaps: ok ? [] : [generated.verification?.note ?? "verification_incomplete"],
        status: ok ? "draft" : "held",
        modelUsed,
      };
    },

    async listReviewedAnswers({ unitId = "all", status = "all" } = {}) {
      const [all, filtered] = await Promise.all([
        aiRepo.listReviewedAnswers({}),
        aiRepo.listReviewedAnswers({ unitId, status }),
      ]);
      const counts = {
        total: all.length,
        approved: all.filter((r) => r.status === "approved").length,
        draft: all.filter((r) => r.status === "draft").length,
        needs_fix: all.filter((r) => r.status === "needs_fix").length,
        held: all.filter((r) => r.status === "held").length,
      };
      return { items: filtered, counts };
    },

    async approveReviewedAnswer({ id, actor }) {
      const existing = await aiRepo.getReviewedAnswerById(id);
      if (!existing) throw notFound("Reviewed answer not found.");
      const approvedBy = actor.fullName || actor.email || "Admin";
      return aiRepo.approveReviewedAnswer({ id, approvedBy });
    },

    async flagReviewedAnswer({ id, reviewerNote, doctrineTopic, actor }) {
      const existing = await aiRepo.getReviewedAnswerById(id);
      if (!existing) throw notFound("Reviewed answer not found.");
      if (!String(reviewerNote ?? "").trim()) {
        throw badRequest("Please enter your correction note before flagging.");
      }
      const createdBy = actor.fullName || actor.email || "Admin";
      return aiRepo.flagReviewedAnswerNeedsFix({
        id,
        reviewerNote: reviewerNote.trim(),
        doctrineTopic: doctrineTopic ?? null,
        createdBy,
      });
    },

    async redraftReviewedAnswer({ id, reviewerNote }) {
      const existing = await aiRepo.getReviewedAnswerById(id);
      if (!existing) throw notFound("Reviewed answer not found.");
      const note = (reviewerNote ?? existing.reviewerNote ?? "").trim() || null;
      const drafted = await this.generateDraftForQuestion({
        questionId: existing.questionId,
        questionText: existing.questionText,
        unitId: existing.unitId,
        mode: existing.mode ?? "exam_answer",
        reviewerNote: note,
      });
      // Redraft always returns to 'draft', never auto-approved.
      return aiRepo.updateReviewedAnswerRedraft({
        id,
        answerMarkdown: drafted.answerMarkdown,
        sources: drafted.sources,
        reasoningCheck: drafted.reasoningCheck,
        gaps: drafted.gaps,
        modelUsed: drafted.modelUsed,
      });
    },

    async bulkApproveReviewedAnswers({ unitId = "all", status = "all", expectedCount, actor }) {
      const approvedBy = actor.fullName || actor.email || "Admin";
      const actual = await aiRepo.countBulkApprovable({ unitId, status });
      if (actual !== expectedCount) {
        throw conflict(
          `The list changed: ${actual} answer(s) would be approved, not ${expectedCount}. Nothing was approved. Refresh and confirm again.`,
        );
      }
      const batchId = randomUUID();
      const approvedCount = await aiRepo.bulkApproveReviewedAnswers({
        unitId,
        status,
        approvedBy,
        batchId,
      });
      return { approvedCount, batchId };
    },

    async revertLastBulkApproval() {
      return aiRepo.revertLastBulkApproval();
    },

    async exportNeedsFixCsv() {
      const rows = await aiRepo.listReviewedAnswers({ status: "needs_fix" });
      const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const header = [
        "id",
        "question_id",
        "unit_id",
        "status",
        "reviewer_note",
        "model_used",
        "drafted_at",
      ].join(",");
      const lines = rows.map((r) =>
        [r.id, r.questionId, r.unitId, r.status, r.reviewerNote ?? "", r.modelUsed, r.draftedAt]
          .map(esc)
          .join(","),
      );
      return [header, ...lines].join("\n");
    },

    async exportReviewedAnswersMarkdown({ unitId = "all", status = "all" } = {}) {
      const rows = await aiRepo.listReviewedAnswers({ unitId, status });
      const blocks = [
        `# Onus AI — Reviewed & Draft Answers Export`,
        `Filter: unit=${unitId}, status=${status} | Total: ${rows.length}`,
        "",
      ];
      for (let i = 0; i < rows.length; i += 1) {
        const r = rows[i];
        blocks.push(
          `---`,
          `## ${i + 1}. [${r.unitId}] ${r.questionId ?? r.id} (${r.status})`,
          `- **Reasoning check:** ${r.reasoningCheck ?? "not_run"}`,
          `- **Model:** ${r.modelUsed ?? "unknown"}`,
          `- **Sources:** ${(r.sources ?? []).join(", ") || "none"}`,
          r.gaps?.length ? `- **Gaps / Notes:** ${r.gaps.join("; ")}` : null,
          r.reviewerNote ? `- **Reviewer Note:** ${r.reviewerNote}` : null,
          "",
          `### Question`,
          r.questionText ?? "",
          "",
          `### Draft Answer`,
          r.correctedAnswerMarkdown || r.answerMarkdown || "",
          "",
        );
      }
      return blocks.filter((b) => b !== null).join("\n");
    },

    listCorpusSuggestions() {
      return aiRepo.listCorpusSuggestions();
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
        const avgLen = allSubmissions.reduce((acc, s) => acc + s.length, 0) / allSubmissions.length;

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
            feedback:
              "Open with the court, take points in order, and close with the relief you seek.",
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
        const coaching = await grader.gradeMoot({
          issue: topic.issue ?? topic.title,
          side: session.side,
          submissions: allSubmissions,
          sources,
        });
        scorecard = {
          score,
          outOf,
          items,
          ...(coaching &&
          (coaching.overall || coaching.strengths.length || coaching.improvements.length)
            ? { coaching }
            : {}),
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
