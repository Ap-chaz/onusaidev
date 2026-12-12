import { AppError } from "../utils/app-error.js";
import {
  PIPELINE_VERSION,
  PROBLEM_SYSTEM_PROMPT,
  PROMPT_VERSION,
  buildSourceSummaryFallback,
  extractFactsDeterministic,
  isProblemQuestion,
  parseJsonCompletion,
  renderProblemDraftToMarkdown,
  resolveModelForMode,
  resolveProviderEndpoint,
  resolveTimeoutForMode,
  runDeterministicCriticChecks,
  spotIssuesDeterministic,
} from "./problem-pipeline.js";

export {
  PIPELINE_VERSION,
  PROBLEM_SYSTEM_PROMPT,
  PROMPT_VERSION,
  isProblemQuestion,
  resolveModelForMode,
};

const DISCLAIMER_EN =
  "_Educational legal study aid only — not a substitute for professional legal advice._";
const DISCLAIMER_SW =
  "_Msaada wa masomo ya sheria pekee — si mbadala wa ushauri wa kitaalamu wa kisheria._";

const LABELS = {
  en: {
    clear: "Verified Kenyan Law Summary",
    way: "Key Principle & Context",
    key: "Study Takeaway",
    issue: "Issue",
    rule: "Rule — Statute & Case Law",
    app: "Application",
    concl: "Conclusion",
    conclText:
      "The outcome turns on how these facts align with the governing authorities. Identify any factual gaps before stating a final position.",
  },
  sw: {
    clear: "Muhtasari wa Sheria ya Kenya Iliyothibitishwa",
    way: "Kanuni Kuu na Muktadha",
    key: "Jambo Kuu la Kukumbuka",
    issue: "Suala",
    rule: "Kanuni — Sheria na Kesi",
    app: "Matumizi",
    concl: "Hitimisho",
    conclText:
      "Hitimisho linategemea jinsi ukweli wa kesi unavyolingana na mamlaka husika. Bainisha mapengo yoyote ya kiukweli kabla ya kutoa msimamo wa mwisho.",
  },
};

/**
 * Render a deterministic, source-grounded study response from retrieved Kenyan
 * authorities without claiming external LLM generation.
 *
 * @param {{
 *   question: string,
 *   mode: string,
 *   language: string,
 *   sources: any[],
 *   topic?: any,
 *   brief?: any,
 *   lastTopicId?: string,
 *   lastMode?: string
 * }} input
 */
function buildGroundedMarkdown(input) {
  const swa = input.language === "sw";
  const lang = swa ? LABELS.sw : LABELS.en;
  const primary = input.sources[0];
  const topic = input.topic;
  const brief = input.brief;

  const verifiedQuote = primary
    ? `**Verified source (${primary.title}, ${primary.citation}):** ${primary.ratio ?? primary.excerpt}`
    : "";

  let md = "";
  if (input.mode === "case_brief" && brief) {
    md = [
      `## Citation\n${brief.caseName} ${brief.citation}`,
      `## Court\n${brief.court} · ${brief.year}`,
      `## Facts\n${brief.facts}`,
      `## Issues\n${(brief.issues ?? []).join(" ")}`,
      `## Holding\n${brief.holding}`,
      `## Ratio Decidendi\n${brief.ratioDecidendi}`,
    ].join("\n");
  } else if (input.mode === "case_brief" && primary.type === "theory") {
    md = `## Jurisprudential Theory / Doctrine\nThis topic is grounded in **${primary.title}** (${primary.citation}).\n## Key Doctrine & Principles\n${primary.excerpt}${primary.ratio && primary.ratio !== primary.excerpt ? `\n\n${primary.ratio}` : ""}`;
  } else if (input.mode === "case_brief") {
    md = `## Statutory / Constitutional Authority\nThis topic is grounded in **${primary.title}** (${primary.citation}). Statutory provisions are summarised by section rather than as a case brief.\n## Verified Provision\n${primary.ratio ?? primary.excerpt}`;
  } else if (input.mode === "exam_answer") {
    const issue = topic?.issue ?? `Whether the facts raise an enforceable obligation under ${primary.title}.`;
    const rule = topic?.rule ?? verifiedQuote;
    const app =
      topic?.application ??
      `Apply ${primary.shortLabel ?? primary.title} (${primary.citation}) step by step to each material fact.`;
    md = `## ${lang.issue}\n${issue}\n## ${lang.rule}\n${rule}\n## ${lang.app}\n${app}\n## ${lang.concl}\n${lang.conclText}`;
  } else if (input.mode === "socratic") {
    const reveal = input.lastMode === "socratic" && topic && input.lastTopicId === topic.id;
    md = reveal
      ? `## Reviewing your reasoning\n${topic.rule}\n## Grounded source\n${verifiedQuote}`
      : `## Let's reason it out\nConsider these checkpoints before checking the rule:\n- What threshold legal rule does **${primary.shortLabel ?? primary.title}** (${primary.citation}) establish?\n- How do the specific facts satisfy or fail that threshold?\n## Source hint\n${primary.principle ?? primary.excerpt}\nReply with your analysis and I will check it against the sources.`;
  } else if (input.mode === "moot") {
    const counters = topic?.counter?.length
      ? topic.counter.map((c) => `- ${c}`).join("\n")
      : `- Counsel challenges whether the threshold in ${primary.shortLabel ?? primary.title} is met on these facts.`;
    const bench = topic?.bench?.length
      ? topic.bench.map((b) => `- ${b}`).join("\n")
      : `- What is your strongest Kenyan authority supporting that submission under ${primary.citation}?`;
    md = `## Opposing counsel's challenge\nYou submitted: “${input.question.trim().slice(0, 240)}”\n${counters}\n## Questions from the bench\n${bench}\n## Authorities to check\n${verifiedQuote}`;
  } else {
    const rule = topic?.rule ?? verifiedQuote;
    const context = primary.principle ?? primary.excerpt;
    const takeaway = input.sources
      .map((s) => `- **${s.shortLabel ?? s.title}** (${s.citation}): ${s.ratio ?? s.excerpt}`)
      .join("\n");
    md = `## ${lang.clear}\n${rule}\n## ${lang.way}\n${context}\n## ${lang.key}\n${takeaway}`;
  }

  return `${md}\n\n${swa ? DISCLAIMER_SW : DISCLAIMER_EN}`;
}

/**
 * Clean AI model-provider abstraction. Uses deterministic grounded retrieval by
 * default (`AI_PROVIDER=grounded`) and supports an external OpenAI-compatible
 * endpoint (`AI_PROVIDER=openai`) strictly constrained to retrieved sources.
 *
 * @param {{ config: import("../config/env.js").AppConfig, logger: import("pino").Logger }} deps
 */
export function createAiProvider({ config, logger }) {
  const provider = config.aiProvider ?? "grounded";
  const isExternal =
    provider === "openai" ||
    provider === "openrouter" ||
    provider === "gemini" ||
    provider === "groq";
  const hasAnyExternalKey = Boolean(config.aiApiKey || config.geminiApiKey || config.groqApiKey);
  const modelName = isExternal ? config.aiModel : "grounded-retrieval-v1";
  const timeoutMs = config.aiTimeoutMs ?? 90_000;
  const fallbackModels = Array.isArray(config.aiFallbackModels) ? config.aiFallbackModels : [];

  async function callExternal({
    model,
    temperature,
    systemPrompt,
    userPrompt,
    jsonMode = false,
    attemptTimeoutMs = Math.min(timeoutMs, 25_000),
    deadlineMs = Date.now() + 65_000,
  }) {
    const candidates = [model, ...fallbackModels.filter((m) => m && m !== model)];
    let lastError = null;
    for (const candidateModel of candidates) {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs < 1500) break;
      const perAttemptMs = Math.max(1500, Math.min(attemptTimeoutMs, remainingMs));
      const target = resolveProviderEndpoint(config, candidateModel);
      if (!target.apiKey) {
        logger.warn({ provider: target.provider, model: target.model }, "Skipping AI candidate without API key");
        continue;
      }
      const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${target.apiKey}`,
        ...(target.provider === "openrouter"
          ? { "HTTP-Referer": config.appOrigin, "X-Title": "Onus AI" }
          : {}),
      };
      try {
        const body = {
          model: target.model,
          temperature,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        };
        const res = await fetch(`${target.baseUrl.replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(perAttemptMs),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          logger.warn(
            { provider: target.provider, model: target.model, status: res.status, detail: errText.slice(0, 400) },
            "External AI provider returned non-OK status",
          );
          throw new Error(`Provider ${target.provider} returned HTTP ${res.status}`);
        }
        const json = await res.json();
        const text = json?.choices?.[0]?.message?.content?.trim();
        if (!text) throw new Error(`Empty completion returned by ${target.provider}.`);
        return text;
      } catch (err) {
        lastError = err;
        logger.warn({ err, provider: target.provider, model: target.model }, "AI model candidate failed; trying next fallback");
      }
    }
    throw lastError ?? new Error("All AI model candidates failed.");
  }

  return {
    providerName: provider,
    modelName,
    promptVersion: PROMPT_VERSION,
    pipelineVersion: PIPELINE_VERSION,
    resolveModel: (mode, isProblem = false) => resolveModelForMode(config, mode, isProblem),

    async extractFacts(question, { deadlineMs } = {}) {
      if (!isExternal || !hasAnyExternalKey) {
        return extractFactsDeterministic(question);
      }
      const problemTimeout = resolveTimeoutForMode(config, "exam_answer", true);
      const effectiveDeadline = deadlineMs ?? Date.now() + 65_000;
      try {
        const raw = await callExternal({
          model: resolveModelForMode(config, "exam_answer", true),
          temperature: 0,
          jsonMode: true,
          attemptTimeoutMs: Math.min(problemTimeout, 12_000),
          deadlineMs: Math.min(effectiveDeadline, Date.now() + 18_000),
          systemPrompt:
            "Extract all facts from the legal problem question into strict JSON: { parties: [{ name, pronoun, role, key_facts: string[], context }], dates: string[], amounts: string[], events: [{ order, summary }] }. Role must be one of 'customer', 'employee', 'seller', 'defendant', 'respondent', or 'claimant'. key_facts must list every distinct factual detail given about that party. Never alter names, pronouns/genders, dates, amounts, numbers, or sequence of events.",
          userPrompt: question,
        });
        return parseJsonCompletion(raw);
      } catch (err) {
        logger.warn({ err }, "External fact extraction failed; using deterministic fallback");
        return extractFactsDeterministic(question);
      }
    },

    async spotIssues(question, facts, allTopics = [], unitId = "all", { deadlineMs } = {}) {
      if (!isExternal || !hasAnyExternalKey) {
        return spotIssuesDeterministic(question, facts, allTopics, unitId);
      }
      const problemTimeout = resolveTimeoutForMode(config, "exam_answer", true);
      const effectiveDeadline = deadlineMs ?? Date.now() + 65_000;
      try {
        const raw = await callExternal({
          model: resolveModelForMode(config, "exam_answer", true),
          temperature: 0,
          jsonMode: true,
          attemptTimeoutMs: Math.min(problemTimeout, 12_000),
          deadlineMs: Math.min(effectiveDeadline, Date.now() + 18_000),
          systemPrompt:
            "Spot all distinct legal issues per party in the Kenyan law problem question. Return strict JSON: { issues: [{ party, doctrine_tag, doctrine_name, issue, query_terms: string[] }] }. Never treat a seller, defendant, employer, or respondent as a claimant unless the question asks to advise them. Use snake_case doctrine_tag matching the relevant area of law (e.g. mere_puff, unilateral_offer, past_consideration, negligence_duty_of_care, vicarious_liability, murder_malice_aforethought, fair_hearing, judicial_review).",
          userPrompt: `Unit: ${unitId}\nFacts JSON:\n${JSON.stringify(facts)}\n\nQuestion:\n${question}`,
        });
        const parsed = parseJsonCompletion(raw);
        if (Array.isArray(parsed?.issues) && parsed.issues.length > 0) return parsed;
        return spotIssuesDeterministic(question, facts, allTopics, unitId);
      } catch (err) {
        logger.warn({ err }, "External issue spotting failed; using deterministic fallback");
        return spotIssuesDeterministic(question, facts, allTopics, unitId);
      }
    },

    async generateProblemAnswer({ question, unitId, language, facts, issuesWithCoverage, sources, criticFeedback, deadlineMs }) {
      if (!isExternal || !hasAnyExternalKey) {
        return { ...buildSourceSummaryFallback({ issuesWithCoverage, sources }), _generationCompleted: false };
      }
      const model = resolveModelForMode(config, "exam_answer", true);
      const problemTimeout = resolveTimeoutForMode(config, "exam_answer", true);
      const effectiveDeadline = deadlineMs ?? Date.now() + 65_000;
      const sourceContext = sources
        .map(
          (s) =>
            `authority_id: ${s.id}\n[${s.index}] ${s.title}${s.citation ? ` (${s.citation})` : " (citation pending review)"}\nPrinciple: ${s.principle ?? ""}\nRatio: ${s.ratio ?? ""}\nExcerpt: ${s.excerpt}`,
        )
        .join("\n\n");
      const userPrompt = [
        `Unit: ${unitId} | Language: ${language === "sw" ? "Kiswahili" : "English"}`,
        `Extracted Facts (apply ALL key_facts for each party; DO NOT alter names, pronouns, amounts, or timing; DO NOT invent facts not stated):\n${JSON.stringify(facts)}`,
        `Spotted Issues & Coverage (use ONLY allowed_authority_ids for each issue):\n${JSON.stringify(issuesWithCoverage.map((i) => ({ party: i.party, doctrine_tag: i.doctrine_tag, doctrine_name: i.doctrine_name, issue: i.issue, covered: i.covered, allowed_authority_ids: (i.coveringSources ?? []).map((s) => s.id) })))}`,
        `Retrieved Verified Sources:\n${sourceContext}`,
        criticFeedback ? `Critic Feedback to Fix:\n${criticFeedback}` : null,
        `Return strict JSON: { sections: [{ party, doctrine, doctrine_tag, covered, issue, rule, authority_ids: string[], application, counter_argument, conclusion, confidence }] }.`,
      ]
        .filter(Boolean)
        .join("\n\n");

      try {
        const raw = await callExternal({
          model,
          temperature: 0.1,
          jsonMode: true,
          attemptTimeoutMs: Math.min(problemTimeout, 30_000),
          deadlineMs: effectiveDeadline,
          systemPrompt: PROBLEM_SYSTEM_PROMPT,
          userPrompt,
        });
        const parsed = parseJsonCompletion(raw);
        if (Array.isArray(parsed?.sections) && parsed.sections.length > 0) {
          return { ...parsed, _generationCompleted: true };
        }
        return { ...buildSourceSummaryFallback({ issuesWithCoverage, sources }), _generationCompleted: false };
      } catch (err) {
        logger.warn({ err }, "External problem answer generation failed; returning source summary fallback");
        return { ...buildSourceSummaryFallback({ issuesWithCoverage, sources }), _generationCompleted: false };
      }
    },

    async verifyProblemDraft({ question, facts, sources, draft, deadlineMs }) {
      const det = runDeterministicCriticChecks({ facts, sources, draft });
      if (!det.passed) {
        return {
          passed: false,
          criticCompleted: false,
          problems: det.problems,
          feedback: det.problems.join(" "),
          unverifiedFilteredCount: det.unverifiedFilteredCount,
        };
      }
      if (!isExternal || !hasAnyExternalKey || draft?._generationCompleted === false || draft?.isFallback) {
        return {
          passed: false,
          criticCompleted: false,
          problems: ["External critic not run (AI generation unavailable or external provider unconfigured)."],
          feedback: "",
          unverifiedFilteredCount: det.unverifiedFilteredCount,
        };
      }
      try {
        const criticTimeout = config.aiTimeoutCriticMs ?? 45_000;
        const effectiveDeadline = deadlineMs ?? Date.now() + 65_000;
        const sourceList = sources.map((s) => `${s.id}: ${s.title} (${s.citation ?? "no citation"}) — ${s.principle ?? s.excerpt}`).join("\n");
        const raw = await callExternal({
          model: config.aiCriticModel ?? resolveModelForMode(config, "exam_answer", true),
          temperature: 0,
          jsonMode: true,
          attemptTimeoutMs: Math.min(criticTimeout, 15_000),
          deadlineMs: effectiveDeadline,
          systemPrompt:
            "You are a strict legal verification critic. Check: (1) every authority_id and every case or statute named in each section's text appears in that section's authority_ids and exists in the retrieved sources; (2) each rule is stated accurately as the source states it; (3) ALL key_facts for each party from Extracted Facts are applied in that party's section, with NO unstated facts invented (for example, do not claim a party 'relied on' something unless the facts say so); (4) a seller, defendant, employer, or respondent is NEVER treated as a claimant; (5) every claimant party and spotted issue has its own section; (6) no unsupported claims. Return strict JSON: { passed: boolean, problems: string[], feedback: string }.",
          userPrompt: `Question:\n${question}\n\nExtracted Facts:\n${JSON.stringify(facts)}\n\nRetrieved Sources:\n${sourceList}\n\nDraft JSON:\n${JSON.stringify(draft)}`,
        });
        const critic = parseJsonCompletion(raw);
        return {
          passed: Boolean(critic?.passed),
          criticCompleted: true,
          problems: Array.isArray(critic?.problems) ? critic.problems : [],
          feedback: String(critic?.feedback ?? ""),
          unverifiedFilteredCount: det.unverifiedFilteredCount,
        };
      } catch (err) {
        logger.warn({ err }, "External critic failed; marking reasoning check as not run");
        return {
          passed: false,
          criticCompleted: false,
          problems: ["External critic timed out or failed."],
          feedback: "",
          unverifiedFilteredCount: det.unverifiedFilteredCount,
        };
      }
    },

    /**
     * @param {{
     *   question: string,
     *   unitId: string,
     *   mode: string,
     *   language: string,
     *   sources: any[],
     *   topic?: any,
     *   brief?: any,
     *   lastTopicId?: string,
     *   lastMode?: string
     * }} input
     */
    async generateTutorAnswer(input) {
      if (!input.sources.length) {
        return {
          contentMarkdown:
            `I couldn't verify a source for that in the current Kenyan law corpus.\n\n${input.language === "sw" ? DISCLAIMER_SW : DISCLAIMER_EN}`,
          verification: {
            verificationStage: "not_found",
            citationsVerified: false,
            reasoningCheck: "not_run",
            verifiedCount: 0,
            unverifiedFilteredCount: 0,
            reviewStatus: "unreviewed",
            note: "No matching verified Kenyan authority was found in the corpus.",
          },
        };
      }

      if (isExternal && hasAnyExternalKey) {
        const activeModel = resolveModelForMode(config, input.mode, false);
        const typeLabel = (t) =>
          t === "theory"
            ? "[Theory / Doctrine]"
            : t === "case"
              ? "[Case]"
              : t === "constitution"
                ? "[Constitution]"
                : "[Statute]";

        const sourceBlocks = input.sources.map((s, i) => {
          const parts = [
            `[${i + 1}] ${typeLabel(s.type)} ${s.title} (${s.citation})`,
            s.principle ? `Principle: ${s.principle}` : null,
            `Content: ${s.excerpt}`,
            s.ratio && s.ratio !== s.excerpt ? `Ratio / Core Doctrine: ${s.ratio}` : null,
            `[URL: ${s.sourceUrl}]`,
          ].filter(Boolean);
          return parts.join("\n");
        });

        if (input.brief) {
          const b = input.brief;
          const issuesText = Array.isArray(b.issues) ? b.issues.join(" ") : (b.issues ?? "");
          sourceBlocks.push(
            [
              "Primary Case Brief Details:",
              `Case: ${b.caseName} (${b.citation})`,
              `Court & Year: ${b.court} · ${b.year}`,
              `Facts: ${b.facts}`,
              b.proceduralHistory ? `Procedural History: ${b.proceduralHistory}` : null,
              issuesText ? `Issues: ${issuesText}` : null,
              `Holding: ${b.holding}`,
              `Ratio Decidendi: ${b.ratioDecidendi}`,
            ]
              .filter(Boolean)
              .join("\n"),
          );
        }

        if (input.topic) {
          const t = input.topic;
          sourceBlocks.push(
            [
              "Syllabus Topic Context:",
              `Topic: ${t.title}`,
              t.issue ? `Issue: ${t.issue}` : null,
              t.rule ? `Rule: ${t.rule}` : null,
              t.application ? `Application: ${t.application}` : null,
            ]
              .filter(Boolean)
              .join("\n"),
          );
        }

        const sourceContext = sourceBlocks.join("\n\n");

        const systemPrompt = [
          "You are Onus AI, a Kenyan legal education study assistant.",
          "Cite ONLY the verified Kenyan authorities (statutes, case law, constitutional provisions) AND jurisprudential theories/doctrines provided below.",
          "Give a thorough, well-structured, exam-ready explanation using all relevant facts, arguments, reasoning, principles, and nuances from the provided sources — do not over-summarize. Never fabricate cases, statutes, or citations.",
          "Clearly separate verified source material from explanatory study commentary.",
          `Respond in ${input.language === "sw" ? "Kiswahili" : "English"} using mode "${input.mode}".`,
          "End with: Educational legal study aid only — not a substitute for professional legal advice.",
        ].join(" ");

        try {
          const userMsg = input.reviewerNote
            ? `Authoritative Reviewer Correction (MUST follow strictly without inventing authorities):\n${input.reviewerNote}\n\nVerified Kenyan sources:\n${sourceContext}\n\nStudent question (${input.unitId}): ${input.question}`
            : `Verified Kenyan sources:\n${sourceContext}\n\nStudent question (${input.unitId}): ${input.question}`;
          const simpleTimeout = resolveTimeoutForMode(config, input.mode, false);
          const text = await callExternal({
            model: activeModel,
            temperature: 0.2,
            systemPrompt,
            userPrompt: userMsg,
            attemptTimeoutMs: simpleTimeout,
          });

          return {
            contentMarkdown: text,
            verification: {
              verificationStage: "verified",
              citationsVerified: true,
              reasoningCheck: "not_run",
              verifiedCount: input.sources.length,
              unverifiedFilteredCount: 0,
              reviewStatus: "unreviewed",
              note: `Generated with ${activeModel} grounded strictly in ${input.sources.length} verified Kenyan source(s).`,
            },
          };
        } catch (error) {
          logger.warn({ err: error }, "External AI provider failed");
          throw new AppError(
            502,
            "AI_PROVIDER_UNAVAILABLE",
            "The AI model provider could not complete this request. Please try again.",
          );
        }
      }

      return {
        contentMarkdown: buildGroundedMarkdown(input),
        verification: {
          verificationStage: "verified",
          citationsVerified: true,
          reasoningCheck: "not_run",
          verifiedCount: input.sources.length,
          unverifiedFilteredCount: 0,
          reviewStatus: "unreviewed",
          note: "Grounded retrieval from verified Kenyan sources (no external generative model configured).",
        },
      };
    },
  };
}
