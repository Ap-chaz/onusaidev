import { AppError } from "../utils/app-error.js";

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
  const isExternal = provider === "openai" || provider === "openrouter";
  const modelName = isExternal ? config.aiModel : "grounded-retrieval-v1";

  return {
    providerName: provider,
    modelName,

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
            status: "not_found",
            verifiedCount: 0,
            unverifiedFilteredCount: 0,
            note: "No matching verified Kenyan authority was found in the corpus.",
          },
        };
      }

      if (isExternal && config.aiApiKey) {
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

        const headers = {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.aiApiKey}`,
          ...(provider === "openrouter"
            ? { "HTTP-Referer": config.appOrigin, "X-Title": "Onus AI" }
            : {}),
        };

        try {
          const res = await fetch(`${config.aiBaseUrl.replace(/\/$/, "")}/chat/completions`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              model: config.aiModel,
              temperature: 0.2,
              messages: [
                { role: "system", content: systemPrompt },
                {
                  role: "user",
                  content: `Verified Kenyan sources:\n${sourceContext}\n\nStudent question (${input.unitId}): ${input.question}`,
                },
              ],
            }),
            signal: AbortSignal.timeout(35_000),
          });

          if (!res.ok) {
            const errText = await res.text().catch(() => "");
            logger.warn(
              { provider, model: config.aiModel, status: res.status, detail: errText.slice(0, 400) },
              "External AI provider returned non-OK status",
            );
            throw new Error(`Provider returned HTTP ${res.status}`);
          }
          const json = await res.json();
          const text = json?.choices?.[0]?.message?.content?.trim();
          if (!text) {
            throw new Error("Empty completion returned by AI provider.");
          }

          return {
            contentMarkdown: text,
            verification: {
              status: "verified",
              verifiedCount: input.sources.length,
              unverifiedFilteredCount: 0,
              note: `Generated with ${config.aiModel} grounded strictly in ${input.sources.length} verified Kenyan source(s).`,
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
          status: "verified",
          verifiedCount: input.sources.length,
          unverifiedFilteredCount: 0,
          note: "Grounded retrieval from verified Kenyan sources (no external generative model configured).",
        },
      };
    },
  };
}
