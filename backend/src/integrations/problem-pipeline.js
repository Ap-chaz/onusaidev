export const PROMPT_VERSION = "v4-unit-neutral-irac-fidelity";
export const PIPELINE_VERSION = "v4-strict-citation-fact-fidelity";

export const PROBLEM_SYSTEM_PROMPT = [
  "You are Onus AI, a Kenyan legal education study assistant.",
  "Use IRAC (Issue, Rule, Application, Conclusion) per party and per issue. Format each section heading as '<Party>: <Doctrine>'.",
  "Apply ALL extracted facts for each party accurately; never alter names, genders/pronouns, dates, amounts, numbers, or the chronological sequence of events, and never state facts that are not in the question.",
  "Never treat a defendant, respondent, seller, employer, or prosecutor as a claimant unless the question asks to advise them.",
  "Where the facts state a decisive detail, state the legal conclusion directly rather than hedging with 'if'.",
  "Where the retrieved sources state an exception or a counter-argument, state the exception or counter-argument explicitly and identify which specific facts would decide it.",
  "List ONLY the authority_ids from that issue's allowed_authority_ids that are actually used in that section. Every case or statute named in a section's text MUST appear in that section's authority_ids.",
  "Do not add generic 'key doctrinal points' lists. No filler.",
  "Kenyan context: cite Kenyan statutes, constitutional provisions, and case law ONLY as they appear in the provided retrieved sources (note English common law via s.2(1) Law of Contract Act (Cap. 23) only when contract law is at issue and that statute is in the retrieved sources).",
  "Cite ONLY authorities present in the provided retrieved sources using their exact authority_id. Never invent cases, citations, or statutory sections. If an issue is not covered by any retrieved source, output covered=false and do not state a confident legal conclusion.",
  "Respond strictly with valid JSON matching the requested schema.",
].join(" ");

/**
 * Detect whether a student query is a multi-fact/multi-party problem question.
 *
 * @param {string} question
 * @param {string} [mode]
 * @returns {boolean}
 */
export function isProblemQuestion(question, mode) {
  const q = String(question ?? "").trim();
  if (!q) return false;
  if (/\badvise\b|\blegal position\b|\bdiscuss the rights\b|\bliable\b|\bconstitutionality\b|\bcriminal liability\b/i.test(q) && q.length >= 60) {
    return true;
  }
  const sentences = q.split(/[.!?]+/).filter((s) => s.trim().length > 10);
  const properNames = q.match(/\b[A-Z][a-z]{2,}\b/g) ?? [];
  const uniqueNames = new Set(
    properNames.filter(
      (w) =>
        ![
          "The", "This", "That", "Advise", "What", "When", "Where", "Under",
          "Kenya", "Kenyan", "Section", "Article", "Act", "Constitution",
        ].includes(w),
    ),
  );
  if (sentences.length >= 3 && uniqueNames.size >= 2) return true;
  if (mode === "exam_answer" && q.length >= 140 && sentences.length >= 2) return true;
  return false;
}

/**
 * Resolve the model name for a given mode and query type.
 *
 * @param {any} config
 * @param {string} mode
 * @param {boolean} isProblem
 * @returns {string}
 */
export function resolveModelForMode(config, mode, isProblem) {
  const provider = config.aiProvider ?? "grounded";
  if (provider !== "openai" && provider !== "openrouter" && provider !== "gemini" && provider !== "groq") {
    return "grounded-retrieval-v1";
  }
  if (isProblem) return config.aiModelProblem ?? config.aiModel;
  if (mode === "exam_answer") return config.aiModelIrac ?? config.aiModel;
  if (mode === "moot") return config.aiModelMoot ?? config.aiModel;
  return config.aiModelSimple ?? config.aiModel;
}

/**
 * Resolve endpoint, API key, and clean model ID for a candidate model.
 * Allows mixing Gemini (generator) and Groq (critic) in the same pipeline.
 *
 * @param {any} config
 * @param {string} rawModel
 */
export function resolveProviderEndpoint(config, rawModel) {
  const m = String(rawModel ?? "").trim();
  const geminiUrl = "https://generativelanguage.googleapis.com/v1beta/openai";
  const groqUrl = "https://api.groq.com/openai/v1";
  const openrouterUrl = "https://openrouter.ai/api/v1";

  if (m.startsWith("gemini:")) {
    return {
      provider: "gemini",
      model: m.slice("gemini:".length),
      baseUrl: geminiUrl,
      apiKey: config.geminiApiKey ?? config.aiApiKey,
    };
  }
  if (m.startsWith("groq:")) {
    return {
      provider: "groq",
      model: m.slice("groq:".length),
      baseUrl: groqUrl,
      apiKey: config.groqApiKey ?? config.aiApiKey,
    };
  }
  if (m.startsWith("openrouter:")) {
    return {
      provider: "openrouter",
      model: m.slice("openrouter:".length),
      baseUrl: openrouterUrl,
      apiKey: config.aiApiKey,
    };
  }
  if (/^(?:gemini-|gemma-)/i.test(m) && (config.geminiApiKey || config.aiProvider === "gemini")) {
    return {
      provider: "gemini",
      model: m,
      baseUrl: geminiUrl,
      apiKey: config.geminiApiKey ?? config.aiApiKey,
    };
  }
  if (/^(?:openai\/gpt-oss|qwen\/qwen3|llama-|mixtral-|allam-)/i.test(m) && (config.groqApiKey || config.aiProvider === "groq")) {
    return {
      provider: "groq",
      model: m,
      baseUrl: groqUrl,
      apiKey: config.groqApiKey ?? config.aiApiKey,
    };
  }
  if (m === "openrouter/free" || /:free$/i.test(m)) {
    return {
      provider: "openrouter",
      model: m,
      baseUrl: openrouterUrl,
      apiKey: config.aiApiKey,
    };
  }
  const p = config.aiProvider ?? "openai";
  return {
    provider: p,
    model: m,
    baseUrl: (config.aiBaseUrl ?? openrouterUrl).replace(/\/$/, ""),
    apiKey:
      p === "gemini"
        ? (config.geminiApiKey ?? config.aiApiKey)
        : p === "groq"
          ? (config.groqApiKey ?? config.aiApiKey)
          : config.aiApiKey,
  };
}

/**
 * Resolve the per-call timeout (ms) for a given mode and query type.
 *
 * @param {any} config
 * @param {string} mode
 * @param {boolean} isProblem
 * @returns {number}
 */
export function resolveTimeoutForMode(config, mode, isProblem) {
  if (isProblem) return config.aiTimeoutProblemMs ?? config.aiTimeoutMs ?? 75_000;
  if (mode === "exam_answer") return config.aiTimeoutIracMs ?? config.aiTimeoutMs ?? 75_000;
  if (mode === "moot") return config.aiTimeoutMootMs ?? config.aiTimeoutMs ?? 60_000;
  return config.aiTimeoutSimpleMs ?? config.aiTimeoutMs ?? 30_000;
}

/**
 * Safely parse JSON from an LLM completion (handles ```json fences).
 * @param {string} raw
 */
export function parseJsonCompletion(raw) {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

const GENERIC_STOP_NAMES = new Set([
  "Advise", "Explain", "Discuss", "Analyze", "Analyse", "Evaluate", "Consider",
  "The", "This", "That", "These", "Those", "When", "After", "Before", "Meanwhile",
  "However", "Although", "Because", "Since", "While", "Where", "What", "Which",
  "Under", "Section", "Article", "Constitution", "Act", "Kenya", "Kenyan",
  "Republic", "State", "Court", "High", "Supreme", "Appeal", "County", "Parliament",
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
  "Jan", "Feb", "Mar", "Apr", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
]);

/**
 * Generic deterministic fact extractor (unit-neutral).
 * Preserves party names, pronouns, dates, amounts, key facts, and chronological sequence.
 *
 * @param {string} question
 */
export function extractFactsDeterministic(question) {
  const q = String(question ?? "");
  const sentences = q
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const parties = [];
  const seen = new Set();

  // Detect multi-word capitalized entities (e.g. "ABC Ltd", "County Government", "City Mall")
  const orgMatches = q.matchAll(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)\b/g);
  for (const m of orgMatches) {
    const entity = m[1].trim();
    const parts = entity.split(/\s+/);
    if (parts.every((p) => GENERIC_STOP_NAMES.has(p))) continue;
    if (seen.has(entity)) continue;
    // Skip if it looks like a sentence start followed by a person's name
    if (GENERIC_STOP_NAMES.has(parts[0])) continue;
    seen.add(entity);
    for (const p of parts) seen.add(p);
    const matchingSentences = sentences.filter((s) => s.includes(entity));
    const joined = matchingSentences.join(" ").toLowerCase();
    const isDefendant = /\b(shop|store|company|ltd|limited|employer|authority|government|ministry|police|hospital|school|placed|refused|passed|enacted|arrested|charged)\b/.test(joined);
    parties.push({
      name: entity,
      pronoun: "it/its",
      role: isDefendant ? "defendant" : "claimant",
      key_facts: matchingSentences,
      context: matchingSentences[0] ?? m[0],
    });
  }

  for (const s of sentences) {
    const matches = s.match(/\b[A-Z][a-z]{2,}\b/g) ?? [];
    for (const name of matches) {
      if (GENERIC_STOP_NAMES.has(name) || seen.has(name)) continue;
      seen.add(name);
      const partySentences = sentences.filter((sent) => new RegExp(`\\b${name}\\b`).test(sent));
      const combined = partySentences.join(" ").toLowerCase();
      let pronoun = "they/them";
      if (/\b(her|she|hers)\b/.test(combined)) pronoun = "she/her";
      else if (/\b(his|he|him)\b/.test(combined)) pronoun = "he/him";

      parties.push({
        name,
        pronoun,
        role: "claimant",
        key_facts: partySentences,
        context: partySentences[0] ?? s,
      });
    }
  }

  const amounts =
    q.match(
      /(?:KES|Kshs?|USD|GBP|£|\$)\s?[\d,]+(?:\.\d+)?|\bhalf[- ]price\b|\bfirst \d+ \w+\b|\bcustomer\s*#?\d+\b|\b\d+(?:st|nd|rd|th)\b/gi,
    ) ?? [];
  const dates =
    q.match(
      /\b(?:\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{2,4}|\d{4})\b/gi,
    ) ?? [];
  const events = sentences.map((s, idx) => ({
    order: idx + 1,
    summary: s,
  }));

  return { parties, dates, amounts, events };
}

/**
 * Generic, unit-neutral deterministic issue spotter used only when external AI
 * is unavailable or unconfigured. Maps claimant parties against `study_topics`
 * by keyword overlap without any question-specific or unit-specific rules.
 *
 * @param {string} question
 * @param {any} facts
 * @param {any[]} [allTopics]
 * @param {string} [unitId]
 */
export function spotIssuesDeterministic(question, facts, allTopics = [], unitId = "all") {
  const q = String(question ?? "");
  const claimants = (facts?.parties ?? []).filter(
    (p) => p.role !== "seller" && p.role !== "defendant" && p.role !== "respondent",
  );
  const unitTopics =
    unitId && unitId !== "all" ? allTopics.filter((t) => t.unitId === unitId) : allTopics;
  const topicPool = unitTopics.length > 0 ? unitTopics : allTopics;

  const extractTerms = (text) =>
    [
      ...new Set(
        String(text ?? "")
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 4 && !["that", "this", "with", "from", "were", "have", "they", "their", "them", "when", "after", "later", "advise", "what"].includes(w)),
      ),
    ].slice(0, 12);

  const matchTopicForText = (text) => {
    const terms = extractTerms(text);
    let best = null;
    let bestScore = 0;
    for (const t of topicPool) {
      const hay = `${t.id} ${t.title} ${t.issue ?? ""} ${t.rule ?? ""}`.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (hay.includes(term)) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return bestScore >= 1 ? best : null;
  };

  if (claimants.length === 0) {
    const matched = matchTopicForText(q);
    return {
      issues: [
        {
          party: "Claimant",
          doctrine_tag: matched ? matched.id.replace(/-/g, "_") : "general_legal_issue",
          doctrine_name: matched?.title ?? "Legal Issue",
          issue: matched?.issue ?? "Whether the stated facts give rise to legal liability or rights.",
          query_terms: extractTerms(q),
        },
      ],
    };
  }

  const issues = claimants.map((p) => {
    const partyText = Array.isArray(p.key_facts) && p.key_facts.length > 0 ? p.key_facts.join(" ") : (p.context ?? q);
    const matched = matchTopicForText(partyText);
    return {
      party: p.name,
      doctrine_tag: matched ? matched.id.replace(/-/g, "_") : "general_legal_issue",
      doctrine_name: matched?.title ?? "Legal Position",
      issue: matched?.issue ?? `What is ${p.name}'s legal position on the stated facts?`,
      query_terms: extractTerms(partyText),
    };
  });

  return { issues };
}

/**
 * Match a spotted issue's doctrine_tag directly against `study_topics`.
 *
 * @param {{ doctrine_tag?: string, doctrine_name?: string }} issue
 * @param {string} unitId
 * @param {any[]} allTopics
 */
export function findTopicByDoctrineTag(issue, unitId, allTopics) {
  const tag = String(issue?.doctrine_tag ?? "").toLowerCase().trim();
  if (!tag) return null;
  const slug = tag.replace(/_/g, "-");
  const pool = unitId && unitId !== "all" ? allTopics.filter((t) => t.unitId === unitId) : allTopics;
  const searchPool = pool.length > 0 ? pool : allTopics;

  const exact =
    searchPool.find((t) => t.id === slug) ??
    searchPool.find((t) => t.id.includes(slug) || slug.includes(t.id)) ??
    searchPool.find((t) => t.title.toLowerCase().includes(tag.replace(/_/g, " ")));
  if (exact) return exact;

  // Generic unit-neutral fallback: score topics by overlap with doctrine_tag, doctrine_name, and query_terms
  const words = [
    ...new Set(
      [
        ...tag.split("_"),
        ...String(issue?.doctrine_name ?? "").toLowerCase().split(/\W+/),
        ...(issue?.query_terms ?? []).flatMap((q) => String(q).toLowerCase().split(/\W+/)),
      ].filter((w) => w.length >= 4),
    ),
  ];
  let best = null;
  let bestScore = 0;
  for (const t of searchPool) {
    const hay = `${t.id} ${t.title} ${t.issue ?? ""} ${t.rule ?? ""}`.toLowerCase();
    let score = 0;
    for (const w of words) {
      if (hay.includes(w)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return bestScore >= 2 ? best : null;
}

/**
 * Match retrieved sources to a specific issue/doctrine tag to determine coverage,
 * keeping per-issue sources strictly relevant to that issue.
 *
 * @param {{ doctrine_tag: string, doctrine_name?: string, issue: string, query_terms?: string[] }} issue
 * @param {any[]} sources
 */
export function findCoveringSourcesForIssue(issue, sources) {
  const tagWords = String(issue.doctrine_tag ?? "")
    .toLowerCase()
    .replace(/_/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const terms = [
    ...new Set(
      [
        ...tagWords,
        ...(issue.query_terms ?? []).flatMap((q) => String(q).toLowerCase().split(/\s+/)),
      ].filter((t) => t.length >= 3),
    ),
  ];

  const phrases = (issue.query_terms ?? [])
    .map((q) => String(q).toLowerCase().trim())
    .filter((q) => q.includes(" ") && q.length >= 5);
  const minHits = terms.length >= 3 ? 2 : 1;
  return sources.filter((s) => {
    // Exclude unrelated doctrine overview entries when the tag specifically targets another doctrine
    if (String(s.id).startsWith("doctrine-") && tagWords.length > 0) {
      const idHay = `${s.id} ${s.title}`.toLowerCase();
      const tagMatch = tagWords.some((w) => idHay.includes(w));
      if (!tagMatch && !terms.some((t) => s.id.toLowerCase().includes(t))) {
        return false;
      }
    }
    const hay = `${s.id} ${s.title} ${s.shortLabel} ${s.principle ?? ""} ${s.ratio ?? ""} ${s.excerpt ?? ""}`.toLowerCase();
    if (phrases.some((p) => hay.includes(p))) return true;
    let hits = 0;
    for (const term of terms) {
      if (new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(hay)) {
        hits += 1;
      }
    }
    return hits >= minHits;
  });
}

/**
 * Extract named cases and statutes mentioned in section prose and verify each
 * appears in that section's `authority_ids`.
 *
 * @param {any} section
 * @param {any[]} allSources
 * @returns {string[]}
 */
export function findUncitedMentionsInSection(section, allSources) {
  const prose = [
    section.issue,
    section.rule,
    section.application,
    section.counter_argument,
    section.conclusion,
  ]
    .filter(Boolean)
    .join(" ");
  const citedIds = new Set(Array.isArray(section.authority_ids) ? section.authority_ids : []);
  const problems = [];

  for (const src of allSources) {
    const candidates = [src.title, src.shortLabel]
      .filter(Boolean)
      .map((label) => String(label).trim());
    // Also check primary party name in "X v Y" citations (e.g., "Pao On", "Carlill", "Partridge", "Boots", "McArdle", "Lampleigh", "High Trees", "Donoghue", "Muruatetu")
    const title = String(src.title ?? "");
    const vMatch = title.match(/^([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,2})\s+v\s+/);
    if (vMatch?.[1] && vMatch[1].length >= 4) candidates.push(vMatch[1]);

    const mentioned = candidates.some((cand) => {
      if (cand.length < 4) return false;
      const escaped = cand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(prose);
    });

    if (mentioned && !citedIds.has(src.id)) {
      problems.push(
        `Section "${section.party}: ${section.doctrine}" names "${src.title}" in text without including "${src.id}" in authority_ids.`,
      );
    }
  }
  return problems;
}

/**
 * Deterministic completeness, key-fact, and citation alignment checks.
 *
 * @param {{ facts: any, spottedIssues: any[], draft: any, sources?: any[], issuesWithCoverage?: any[] }} input
 */
export function runCompletenessCheck({ facts, spottedIssues, draft, sources = [], issuesWithCoverage = [] }) {
  const problems = [];
  const sections = Array.isArray(draft?.sections) ? draft.sections : [];

  const sellerNames = new Set(
    (facts?.parties ?? [])
      .filter((p) => p.role === "seller" || p.role === "defendant" || p.role === "respondent")
      .map((p) => String(p.name).toLowerCase()),
  );

  for (const sec of sections) {
    const secParty = String(sec.party ?? "").toLowerCase();
    if (sellerNames.has(secParty)) {
      problems.push(`Defendant/seller "${sec.party}" was improperly treated as a claimant.`);
    }
  }

  const claimants = (facts?.parties ?? []).filter(
    (p) => p.role !== "seller" && p.role !== "defendant" && p.role !== "respondent",
  );
  for (const c of claimants) {
    const nameLower = String(c.name).toLowerCase();
    const matchingSection = sections.find((s) =>
      String(s.party ?? "").toLowerCase().includes(nameLower),
    );
    if (!matchingSection) {
      problems.push(`Missing section for party "${c.name}".`);
      continue;
    }

    // Verify key facts for this party appear in their section
    const keyFacts = Array.isArray(c.key_facts) ? c.key_facts : c.context ? [c.context] : [];
    const secText = `${matchingSection.issue ?? ""} ${matchingSection.application ?? ""} ${matchingSection.counter_argument ?? ""} ${matchingSection.conclusion ?? ""}`.toLowerCase();
    for (const kf of keyFacts) {
      const tokens = String(kf)
        .toLowerCase()
        .match(/\b(?:\d+|#\d+|half[- ]price|refund|cheaper|bought|bonus|first)\b/g) ?? [];
      for (const tok of tokens) {
        const cleanTok = tok.replace(/^#/, "");
        if (!secText.includes(tok) && !secText.includes(cleanTok)) {
          problems.push(`Section for "${c.name}" omits key fact token "${tok}" from extracted facts.`);
        }
      }
    }
  }

  for (const iss of spottedIssues ?? []) {
    const issParty = String(iss.party ?? "").toLowerCase();
    const issTag = String(iss.doctrine_tag ?? "").toLowerCase();
    const mapped = sections.some(
      (s) =>
        (issTag && String(s.doctrine_tag ?? "").toLowerCase() === issTag) ||
        (issParty && String(s.party ?? "").toLowerCase().includes(issParty)),
    );
    if (!mapped) {
      problems.push(`Spotted issue "${iss.doctrine_tag}" for ${iss.party} is missing from output.`);
    }
  }

  // Verify every named case/statute in a section's text is in that section's authority_ids
  if (sources.length > 0) {
    for (const sec of sections) {
      problems.push(...findUncitedMentionsInSection(sec, sources));
    }
  }

  // Verify per-issue authority_ids only include sources retrieved for that issue
  if (issuesWithCoverage.length > 0) {
    for (const sec of sections) {
      const matchingIssue = issuesWithCoverage.find(
        (i) =>
          String(i.doctrine_tag ?? "").toLowerCase() === String(sec.doctrine_tag ?? "").toLowerCase() ||
          String(i.party ?? "").toLowerCase() === String(sec.party ?? "").toLowerCase(),
      );
      if (matchingIssue && Array.isArray(matchingIssue.coveringSources) && matchingIssue.coveringSources.length > 0) {
        const allowed = new Set(matchingIssue.coveringSources.map((s) => s.id));
        for (const id of sec.authority_ids ?? []) {
          if (!allowed.has(id)) {
            problems.push(`Section "${sec.party}: ${sec.doctrine}" includes authority "${id}" not retrieved for that issue.`);
          }
        }
      }
    }
  }

  return { passed: problems.length === 0, problems };
}

/**
 * Validate structured JSON draft against retrieved sources and extracted facts.
 *
 * @param {{ facts: any, sources: any[], draft: any }} input
 */
export function runDeterministicCriticChecks({ facts, sources, draft }) {
  const retrievedIds = new Set(sources.map((s) => s.id));
  const problems = [];
  let unverifiedFilteredCount = 0;

  const sections = Array.isArray(draft?.sections) ? draft.sections : [];
  if (sections.length === 0) {
    problems.push("Draft contains no IRAC issue sections.");
  }

  for (const sec of sections) {
    const rawIds = Array.isArray(sec.authority_ids) ? sec.authority_ids : [];
    const validIds = [...new Set(rawIds.filter((id) => retrievedIds.has(id)))];
    unverifiedFilteredCount += rawIds.length - validIds.length;
    if (rawIds.length !== validIds.length) {
      problems.push(`Section "${sec.doctrine ?? sec.party}" cited unverified authority IDs.`);
    }
    sec.authority_ids = validIds;
    if (sec.covered && validIds.length === 0) {
      sec.covered = false;
      sec.conclusion = "Not covered by the verified corpus yet.";
    }
  }

  // Verify pronouns of extracted parties are not flipped in rendered text
  const combinedText = sections
    .map((s) => `${s.issue ?? ""} ${s.application ?? ""} ${s.conclusion ?? ""}`)
    .join(" ");
  for (const p of facts?.parties ?? []) {
    if (!p?.name || !p?.pronoun) continue;
    if (p.pronoun === "she/her") {
      const flipped = new RegExp(`\\b${p.name}\\b[^.?!]{0,80}\\b(he|him|his)\\b`, "i");
      if (flipped.test(combinedText)) {
        problems.push(`Pronoun mismatch for ${p.name}: facts specify she/her.`);
      }
    } else if (p.pronoun === "he/him") {
      const flipped = new RegExp(`\\b${p.name}\\b[^.?!]{0,80}\\b(she|her|hers)\\b`, "i");
      if (flipped.test(combinedText)) {
        problems.push(`Pronoun mismatch for ${p.name}: facts specify he/him.`);
      }
    }
  }

  return {
    passed: problems.length === 0,
    problems,
    unverifiedFilteredCount,
  };
}

/**
 * Fallback builder when external AI is unavailable or unconfigured.
 * NEVER invents legal analysis: returns retrieved source summaries only plus a clear notice.
 *
 * @param {{
 *   issuesWithCoverage: Array<{ party: string, doctrine_tag: string, doctrine_name: string, issue: string, covered: boolean, coveringSources: any[] }>,
 *   sources: any[]
 * }} input
 */
export function buildSourceSummaryFallback({ issuesWithCoverage }) {
  const sections = issuesWithCoverage.map((item) => {
    if (!item.covered || !item.coveringSources?.length) {
      return {
        party: item.party,
        doctrine: item.doctrine_name,
        doctrine_tag: item.doctrine_tag,
        covered: false,
        issue: item.issue,
        rule: "Not covered by the verified corpus yet.",
        authority_ids: [],
        application: `AI unavailable: could not generate a full analysis, and no verified source in the current corpus covers **${item.doctrine_name}**.`,
        counter_argument: "",
        conclusion: "Not covered by the verified corpus yet — could not generate a full analysis.",
        confidence: "low",
      };
    }

    const summaries = item.coveringSources
      .map((s) => `- **${s.title}**${s.citation ? ` (${s.citation})` : ""}: ${s.principle ?? s.ratio ?? s.excerpt}`)
      .join("\n");

    return {
      party: item.party,
      doctrine: item.doctrine_name,
      doctrine_tag: item.doctrine_tag,
      covered: true,
      issue: item.issue,
      rule: summaries,
      authority_ids: item.coveringSources.map((s) => s.id),
      application: "AI unavailable: showing retrieved source summaries only. Could not generate a full IRAC analysis.",
      counter_argument: "",
      conclusion: "Could not generate a full analysis — review the verified sources above with your lecturer.",
      confidence: "low",
    };
  });

  return { isFallback: true, sections };
}

/**
 * Render validated structured problem-question JSON into clean IRAC markdown
 * with contiguous per-section authority numbering ([1], [2], ...).
 *
 * @param {{ isFallback?: boolean, sections: any[] }} draft
 * @param {any[]} sources
 */
export function renderProblemDraftToMarkdown(draft, sources) {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const blocks = [];

  if (draft?.isFallback) {
    blocks.push(
      "> **AI unavailable: showing a source summary only.** Could not generate a full analysis.",
    );
  }

  const uncovered = (draft.sections ?? []).filter((s) => !s.covered);
  if (uncovered.length > 0) {
    blocks.push(
      `> **Corpus Coverage Notice:** ${uncovered.length} issue(s) (${uncovered.map((u) => u.doctrine).join(", ")}) are not covered by the verified corpus yet and have been logged for review.`,
    );
  }

  for (const sec of draft.sections ?? []) {
    const heading = sec.party ? `## ${sec.party}: ${sec.doctrine}` : `## ${sec.doctrine}`;
    if (!sec.covered) {
      blocks.push(
        [
          heading,
          `**Issue:** ${sec.issue}`,
          `**Status:** Not covered by the verified corpus yet.`,
          sec.application ? `**Note:** ${sec.application}` : null,
        ]
          .filter(Boolean)
          .join("\n\n"),
      );
      continue;
    }

    // Renumber authorities contiguously per section ([1], [2], ...)
    const authRefs = (sec.authority_ids ?? [])
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((s, idx) => `[${idx + 1}] ${s.title}${s.citation ? ` (${s.citation})` : ""}`)
      .join("; ");

    blocks.push(
      [
        heading,
        `**Issue:** ${sec.issue}`,
        `**Rule:** ${sec.rule}${authRefs ? ` *Authorities: ${authRefs}.*` : ""}`,
        `**Application:** ${sec.application}`,
        sec.counter_argument ? `**Exception / Counter-argument:** ${sec.counter_argument}` : null,
        `**Conclusion:** ${sec.conclusion}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
    );
  }

  blocks.push("_Educational legal study aid only — not a substitute for professional legal advice._");
  return blocks.join("\n\n");
}
