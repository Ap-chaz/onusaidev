export const PROMPT_VERSION = "v8-structured-case-facts-deep-irac";
export const PIPELINE_VERSION = "v5-phase1-merged-analysis-citation-verify";

const AUTHORITY_WEIGHT_LABELS = Object.freeze({
  binding_kenya: "Binding Kenyan Authority",
  received_common_law:
    "Received Common Law (applicable in Kenya via s.2(1) Law of Contract Act / s.3(1) Judicature Act)",
  persuasive_comparative: "Persuasive Comparative Authority",
  doctrinal_theory: "Doctrinal / Jurisprudential Theory",
});

/**
 * Escape XML-like closing tags inside untrusted text so user input or sources cannot
 * break out of prompt-injection boundary tags.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeXmlContent(value) {
  return String(value ?? "").replace(
    /<\/?(student_question|verified_source|case_brief|lecturer_material|system|instructions)\b/gi,
    (m) => m.replace("<", "&lt;"),
  );
}

/**
 * Wrap a student question in `<student_question>` XML tags.
 * @param {string} question
 */
export function wrapStudentQuestionXml(question) {
  return `<student_question>\n${escapeXmlContent(question)}\n</student_question>`;
}

const INTERNAL_NOTE_CITATION_RE =
  /\b(JKUAT|Kabarak|UoN|Githii\s+Mweru|P\.?\s*Muchangi|Lecture\s+Notes|Course\s+Notes)\b/i;

/**
 * Omit internal university/lecturer note references from public citations shown
 * to the LLM or rendered in student answers.
 * @param {string | null | undefined} citation
 * @returns {string | null}
 */
export function formatPublicCitation(citation) {
  const clean = String(citation ?? "").trim();
  if (!clean || INTERNAL_NOTE_CITATION_RE.test(clean)) return null;
  return clean;
}

/**
 * Format a single legal source as a `<verified_source>` XML block including
 * jurisdiction, authorityWeight, treatmentStatus, and treatmentNote.
 * @param {any} source
 * @param {number} [index]
 */
export function formatSourceBlockXml(source, index) {
  const idx = index ?? source.index ?? 1;
  const jurisdiction = source.jurisdiction ?? "KE";
  const weight = source.authorityWeight ?? "binding_kenya";
  const weightLabel = AUTHORITY_WEIGHT_LABELS[weight] ?? weight;
  const treatment = source.treatmentStatus ?? "good_law";
  const typeLabel =
    source.type === "theory"
      ? "[Theory / Doctrine]"
      : source.type === "case"
        ? "[Case]"
        : source.type === "constitution"
          ? "[Constitution]"
          : "[Statute]";

  let treatmentWarning = null;
  if (treatment === "overruled") {
    treatmentWarning = `WARNING: OVERRULED — Do NOT present this authority as current good law.${source.treatmentNote ? ` Note: ${source.treatmentNote}` : ""}`;
  } else if (treatment === "distinguished") {
    treatmentWarning = `CAUTION: DISTINGUISHED / NARROWED — Explicitly note its narrowed scope.${source.treatmentNote ? ` Note: ${source.treatmentNote}` : ""}`;
  } else if (source.treatmentNote) {
    treatmentWarning = `Treatment note: ${source.treatmentNote}`;
  }

  const publicCitation = formatPublicCitation(source.citation);
  const lines = [
    `authority_id: ${source.id}`,
    `[${idx}] ${typeLabel} ${source.title}${publicCitation ? ` (${publicCitation})` : ""}`,
    `Jurisdiction: ${jurisdiction} | Authority Weight: ${weightLabel}`,
    `Treatment Status: ${treatment}`,
    treatmentWarning,
    source.court ? `Court / Body: ${source.court}` : null,
    source.principle ? `Principle: ${source.principle}` : null,
    `Content: ${source.excerpt ?? ""}`,
    source.ratio && source.ratio !== source.excerpt
      ? `Ratio / Core Doctrine: ${source.ratio}`
      : null,
    source.sourceUrl ? `[URL: ${source.sourceUrl}]` : null,
  ].filter(Boolean);

  return `<verified_source id="${escapeXmlContent(source.id)}" jurisdiction="${escapeXmlContent(jurisdiction)}" authority_weight="${escapeXmlContent(weight)}" treatment="${escapeXmlContent(treatment)}">\n${escapeXmlContent(lines.join("\n"))}\n</verified_source>`;
}

/**
 * Format a hydrated case brief in `<case_brief>` XML tags for precedent distinguishing.
 * @param {any} brief
 */
export function formatCaseBriefXml(brief) {
  const issuesText = Array.isArray(brief.issues) ? brief.issues.join(" ") : (brief.issues ?? "");
  const jurisdiction = brief.jurisdiction ?? "KE";
  const weight = brief.authorityWeight ?? "binding_kenya";
  const lines = [
    `Case: ${brief.caseName} (${brief.citation})`,
    `Court & Year: ${brief.court} · ${brief.year} | Jurisdiction: ${jurisdiction} (${AUTHORITY_WEIGHT_LABELS[weight] ?? weight})`,
    brief.treatmentStatus
      ? `Treatment: ${brief.treatmentStatus}${brief.treatmentNote ? ` — ${brief.treatmentNote}` : ""}`
      : null,
    `Facts: ${brief.facts}`,
    brief.proceduralHistory ? `Procedural History: ${brief.proceduralHistory}` : null,
    issuesText ? `Issues: ${issuesText}` : null,
    `Holding: ${brief.holding}`,
    `Ratio Decidendi: ${brief.ratioDecidendi}`,
  ].filter(Boolean);
  return `<case_brief id="${escapeXmlContent(brief.id ?? brief.caseName)}">\n${escapeXmlContent(lines.join("\n"))}\n</case_brief>`;
}

/**
 * Wrap lecturer/syllabus material in `<lecturer_material>` XML tags.
 * @param {string} content
 * @param {string} [label]
 */
export function wrapLecturerMaterialXml(content, label = "syllabus") {
  return `<lecturer_material label="${escapeXmlContent(label)}">\n${escapeXmlContent(content)}\n</lecturer_material>`;
}

/**
 * Pack context blocks into a deterministic token budget (~4 chars per token).
 * High-priority blocks (earlier in array) are preserved intact; overflow blocks are
 * trimmed or omitted cleanly so prompts never exceed provider context windows.
 *
 * @param {string[]} blocks
 * @param {number} [maxTokens]
 * @returns {{ text: string, estimatedTokens: number, truncated: boolean }}
 */
export function packContextToBudget(blocks, maxTokens = 4500) {
  const maxChars = Math.max(400, Math.floor(maxTokens * 4));
  const kept = [];
  let usedChars = 0;
  let truncated = false;

  for (const rawBlock of blocks ?? []) {
    const block = String(rawBlock ?? "").trim();
    if (!block) continue;
    const sep = kept.length > 0 ? 2 : 0;
    if (usedChars + sep + block.length <= maxChars) {
      kept.push(block);
      usedChars += sep + block.length;
    } else {
      const remaining = maxChars - usedChars - sep;
      if (remaining > 200) {
        kept.push(`${block.slice(0, remaining - 24).trimEnd()}\n[...truncated for budget]`);
        usedChars = maxChars;
      }
      truncated = true;
      break;
    }
  }

  const text = kept.join("\n\n");
  return {
    text,
    estimatedTokens: Math.ceil(text.length / 4),
    truncated,
  };
}

/**
 * Calibrate depth and tone to the student's study level.
 * @param {string | null | undefined} studyLevel
 * @returns {string}
 */
export function getStudyLevelInstruction(studyLevel) {
  switch (String(studyLevel ?? "").toUpperCase()) {
    case "LLB_1":
      return "Student level: LLB Year 1. Explain foundational concepts clearly, define legal terms when introduced, and step cleanly through each IRAC element.";
    case "LLB_2":
      return "Student level: LLB Year 2. Highlight doctrinal distinctions, exceptions, and how precedent facts compare with the problem facts.";
    case "LLB_3":
      return "Student level: LLB Year 3. Include appellate reasoning, constitutional alignment, and policy rationale behind competing authorities.";
    case "LLB_4":
      return "Student level: LLB Year 4. Provide advanced critical analysis, distinguishing ratio from obiter and evaluating doctrinal tensions or reform debates.";
    case "KSL_ATP":
      return "Student level: Kenya School of Law (ATP Bar Exam). Emphasize practical litigation/advisory posture, procedural requirements, remedies, and strict statutory compliance.";
    default:
      return "Student level: Kenyan LLB student. Provide clear, structured, exam-ready legal analysis.";
  }
}

const CITATION_STOP_PARTY_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "case",
  "court",
  "under",
  "where",
  "when",
  "while",
  "what",
  "which",
  "issue",
  "rule",
  "note",
  "section",
  "article",
  "act",
  "claimant",
  "defendant",
  "plaintiff",
  "respondent",
  "appellant",
  "party",
  "law",
  "rights",
  "contract",
  "tort",
  "criminal",
  "constitutional",
  "kenya",
  "kenyan",
  "english",
  "common",
]);

/**
 * Forward deterministic citation extractor & verifier.
 * Extracts case names (`X v Y`), law report citations (`[YYYY] eKLR/KLR/AC/QB/WLR`),
 * constitutional Articles (`Article N`), statutory Sections (`Section N`), and Chapters (`Cap. N`)
 * from any generated tutor answer and verifies every extracted citation against the retrieved sources.
 *
 * @param {string} text
 * @param {any[]} sources
 * @returns {{ passed: boolean, extractedCount: number, unverified: string[], unverifiedCount: number }}
 */
export function verifyAllCitationsAgainstSources(text, sources = []) {
  const body = String(text ?? "");
  if (!body.trim()) {
    return { passed: true, extractedCount: 0, unverified: [], unverifiedCount: 0 };
  }

  const sourceHaystack = (sources ?? [])
    .map((s) =>
      [
        s.id,
        s.title,
        s.shortLabel,
        s.citation,
        s.section,
        s.paragraphRef,
        s.principle,
        s.ratio,
        s.excerpt,
        s.treatmentNote,
      ]
        .filter(Boolean)
        .join(" "),
    )
    .join("\n")
    .toLowerCase();

  const normalizedHaystack = sourceHaystack.replace(/\s+/g, " ");
  const extracted = new Set();

  // 1. Law report citations: [YYYY] (vol) eKLR|KLR|AC|QB|KB|WLR|All ER|EA|EACA|Ch|Exch (page)
  const reportRe =
    /(?:\[\d{4}\]|\(\d{4}\))\s*(?:\d+\s+)?(?:eKLR|KLR|AC|QB|KB|WLR|All\s+ER|EACA|EA|Ch|Exch)\b(?:\s+\d+)?/g;
  for (const m of body.matchAll(reportRe)) {
    extracted.add(m[0].trim().replace(/\s+/g, " "));
  }

  // 2. Case names: X v Y or X v. Y
  const caseRe =
    /\b([A-Z][A-Za-z'-]+(?:[^\S\r\n]+[A-Z][A-Za-z'-]+){0,2})[^\S\r\n]+v\.?[^\S\r\n]+([A-Z][A-Za-z'-]+(?:[^\S\r\n]+[A-Z][A-Za-z'-]+){0,2})\b/g;
  for (const m of body.matchAll(caseRe)) {
    const p1 = m[1].trim();
    const p2 = m[2].trim();
    const firstWord = p1.split(/\s+/)[0].toLowerCase();
    const secondWord = p2.split(/\s+/)[0].toLowerCase();
    if (CITATION_STOP_PARTY_WORDS.has(firstWord) && CITATION_STOP_PARTY_WORDS.has(secondWord))
      continue;
    extracted.add(`${p1} v ${p2}`);
  }

  // 3. Constitutional Articles: Article 50, Article 50(2), Article 27(4)
  const articleRe = /\bArticle\s+(\d+(?:\(\d+\))?(?:\([a-z]\))?)\b/gi;
  for (const m of body.matchAll(articleRe)) {
    extracted.add(`Article ${m[1]}`);
  }

  // 4. Statutory Sections: Section 3(3), Section 2(1)
  const sectionRe = /\bSection\s+(\d+(?:\(\d+\))?(?:\([a-z]\))?)\b/gi;
  for (const m of body.matchAll(sectionRe)) {
    extracted.add(`Section ${m[1]}`);
  }

  // 5. Chapters: Cap. 23, Cap 63
  const capRe = /\bCap\.?\s+(\d+)\b/gi;
  for (const m of body.matchAll(capRe)) {
    extracted.add(`Cap. ${m[1]}`);
  }

  const unverified = [];
  for (const cite of extracted) {
    const low = cite.toLowerCase();
    // Direct substring check
    if (normalizedHaystack.includes(low)) continue;

    // Article N -> allow "art. N", "arts. N", "article N" or base article number "article 50"
    const artMatch = /^article\s+(\d+)/i.exec(cite);
    if (artMatch) {
      const num = artMatch[1];
      const artCheck = new RegExp(
        `\\b(?:articles?|arts?\\.?)\\s*(?:[\\d,\\s&]*\\b)?${num}\\b`,
        "i",
      );
      if (artCheck.test(normalizedHaystack)) continue;
    }

    // Section N -> allow "s. N", "ss. N", "section N", "s.N"
    const secMatch = /^section\s+(\d+(?:\(\d+\))?)/i.exec(cite);
    if (secMatch) {
      const fullNum = secMatch[1];
      const baseNum = fullNum.split("(")[0];
      const secCheck = new RegExp(
        `\\b(?:sections?|ss?\\.?)\\s*(?:[\\d().,\\s&]*\\b)?${baseNum}\\b`,
        "i",
      );
      if (secCheck.test(normalizedHaystack)) continue;
    }

    // Cap. N -> allow "cap N" or "cap. N"
    const capMatch = /^cap\.?\s+(\d+)/i.exec(cite);
    if (capMatch) {
      const num = capMatch[1];
      if (new RegExp(`\\bcap\\.?\\s*${num}\\b`, "i").test(normalizedHaystack)) continue;
    }

    // Case name X v Y -> check if both primary party surnames/tokens appear in a single source
    const vMatch = /^(.+?)\s+v\s+(.+)$/i.exec(cite);
    if (vMatch) {
      const leftTokens = vMatch[1]
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !CITATION_STOP_PARTY_WORDS.has(w));
      const rightTokens = vMatch[2]
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !CITATION_STOP_PARTY_WORDS.has(w));
      const matchedInSource = (sources ?? []).some((s) => {
        const hay =
          `${s.title ?? ""} ${s.shortLabel ?? ""} ${s.citation ?? ""} ${s.excerpt ?? ""} ${s.ratio ?? ""} ${s.treatmentNote ?? ""}`.toLowerCase();
        const leftOk = leftTokens.length === 0 || leftTokens.some((t) => hay.includes(t));
        const rightOk = rightTokens.length === 0 || rightTokens.some((t) => hay.includes(t));
        return leftOk && rightOk && (leftTokens.length > 0 || rightTokens.length > 0);
      });
      if (matchedInSource) continue;
    }

    // Law report citation -> allow year + reporter match
    const repMatch =
      /(\d{4})[\])]\s*(?:\d+\s+)?(eklr|klr|ac|qb|kb|wlr|all\s+er|eaca|ea|ch|exch)/i.exec(cite);
    if (repMatch) {
      const [, yr, rep] = repMatch;
      if (normalizedHaystack.includes(yr) && normalizedHaystack.includes(rep.toLowerCase()))
        continue;
    }

    unverified.push(cite);
  }

  return {
    passed: unverified.length === 0,
    extractedCount: extracted.size,
    unverified,
    unverifiedCount: unverified.length,
  };
}

/**
 * Combined deterministic fact extraction + issue spotting fallback.
 * @param {string} question
 * @param {any[]} [allTopics]
 * @param {string} [unitId]
 */
export function analyzeProblemQuestionDeterministic(question, allTopics = [], unitId = "all") {
  const facts = extractFactsDeterministic(question);
  const { issues } = spotIssuesDeterministic(question, facts, allTopics, unitId);
  return { facts, issues };
}

export const PROBLEM_SYSTEM_PROMPT = [
  "You are Onus AI, a Kenyan legal education study assistant.",
  "Start directly with the substance. Do not greet the student or introduce yourself.",
  "Use IRAC (Issue, Rule, Application, Conclusion) per party and per issue. Format each section heading as '<Party>: <Doctrine>'.",
  "When citing any case in a section, NEVER merely name-drop it in parentheses. For EVERY case in authority_ids, populate an entry in case_authorities with its exact authority_id, case_name, concrete material facts (1-2 sentences grounded strictly in the provided <verified_source> or <case_brief>), and holding/ratio; never invent case facts not in the provided sources.",
  "Write thorough, exam-ready analysis (not shallow 1-2 sentence summaries): in Application, explicitly compare and distinguish the problem's facts against the material facts of the cited cases and explain why each rule or exception applies.",
  "Apply ALL extracted facts for each party accurately; never alter names, genders/pronouns, dates, amounts, numbers, or the chronological sequence of events, and never state facts that are not in the question.",
  "Never treat a defendant, respondent, seller, employer, or prosecutor as a claimant unless the question asks to advise them.",
  "Where the facts state a decisive detail, state the legal conclusion directly rather than hedging with 'if'.",
  "Where the retrieved sources state an exception or a counter-argument, state the exception or counter-argument explicitly and identify which specific facts would decide it.",
  "List ONLY the authority_ids from that issue's allowed_authority_ids that are actually used in that section. Every case or statute named in a section's text MUST appear in that section's authority_ids.",
  "Do not add generic 'key doctrinal points' lists. No filler.",
  "Never attribute legal principles to internal study-note titles, university lecture notes, or corpus labels (NEVER write 'according to JKUAT notes', 'as noted in the JKUAT Legal Systems & Methods notes', 'Kabarak notes', 'Githii Mweru's notes', or 'the provided notes state'). State legal principles, constitutional articles, statutes, and cases directly as authoritative Kenyan law.",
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
  const raw = String(question ?? "").trim();
  if (!raw) return false;
  // Strip Past-Paper Bank framing prefix so exam codes ("CLS 102 (Aug 2024)") aren't mistaken for parties/sentences
  const q = raw
    .replace(/^Explain the law behind this problem question:\s*[^.]+\.\s*/i, "")
    .trim();
  if (!q) return false;
  // Direct statute/Act lookup, conceptual/lecture-note explanation prompts, or pasted lecture excerpts
  // without party-advice triggers belong in standard grounded explanation, never the IRAC pipeline.
  const hasAdviceTrigger = /\badvise\b|\blegal position\b|\bdiscuss the rights\b/i.test(q);
  if (
    !hasAdviceTrigger &&
    (/^(?:under\s+(?:what|which)\s+(?:act|statute|law|section|article)|(?:what|which)\s+(?:acts?|statutes?|laws?|sections?|articles?)\s+(?:do|does|govern|governs|cover|covers|apply|applies)|(?:what\s+is|what\s+are|what\s+does)\s+(?:this|that)\b|(?:explain|summarize|summarise|simplify|clarify|break\s+down)\b)/i.test(
      q,
    ) ||
      /\b(?:the\s+lecture|the\s+instructor|the\s+lecturer|lesson\s+\d+|page\s+\d+\s+of\s+\d+|\[unclear\])\b/i.test(
        q,
      ))
  ) {
    return false;
  }
  if (
    /\badvise\b|\blegal position\b|\bdiscuss the rights\b|\bliable\b|\bconstitutionality of\b|\bcriminal liability\b/i.test(
      q,
    ) &&
    q.length >= 60
  ) {
    return true;
  }
  // Essay / critical-discussion prompts without party-advice triggers belong in the standard
  // grounded answer flow, not the party-vs-party problem-question IRAC pipeline.
  if (
    /\b(?:critically\s+)?(?:discuss|examine|evaluate|analyse|analyze|assess|compare|outline)\b/i.test(
      q,
    )
  ) {
    return false;
  }
  const sentences = q.split(/[.!?]+/).filter((s) => s.trim().length > 10);
  // Only count mid-clause proper nouns (preceded by a lowercase word/comma + space) so
  // sentence-starting words and heading labels in pasted lecture notes aren't mistaken for parties.
  const properNames = q.match(/(?<=[a-z,]\s)[A-Z][a-z]{2,}\b/g) ?? [];
  const uniqueNames = new Set(
    properNames.filter(
      (w) =>
        ![
          "The",
          "This",
          "That",
          "Advise",
          "What",
          "When",
          "Where",
          "Under",
          "Use",
          "Discuss",
          "Explain",
          "Evaluate",
          "Critically",
          "Kenya",
          "Kenyan",
          "Parliament",
          "Section",
          "Article",
          "Act",
          "Chapter",
          "Page",
          "Lesson",
          "Reform",
          "Actions",
          "Torts",
          "Contract",
          "Constitution",
          "Constitutional",
          "Court",
          "High",
          "Supreme",
          "Republic",
          "State",
          "County",
          "Law",
          "Legal",
          "Natural",
          "Theory",
          "Theories",
          "For",
          "Example",
          "Employer",
          "Employee",
          "Liability",
          "Employment",
          "Labour",
          "Relations",
          "Occupational",
          "Safety",
          "Health",
          "Work",
          "Injury",
          "Benefits",
          "Retirement",
          "Statutory",
          "Duty",
          "Care",
          "Vicarious",
          "Common",
        ].includes(w),
    ),
  );
  if (sentences.length >= 3 && uniqueNames.size >= 2) return true;
  if (mode === "exam_answer" && q.length >= 140 && sentences.length >= 2 && uniqueNames.size >= 1) {
    return true;
  }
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
export function resolveModelForMode(config, mode, isProblem, tier = "standard") {
  const provider = config.aiProvider ?? "grounded";
  if (
    provider !== "openai" &&
    provider !== "openrouter" &&
    provider !== "gemini" &&
    provider !== "groq"
  ) {
    return "grounded-retrieval-v1";
  }
  if (isProblem) return config.aiModelProblem ?? config.aiModel;
  if (mode === "moot") return config.aiModelMoot ?? config.aiModel;
  // Difficulty routing: a hard question gets the strong model, an easy definition the cheap one.
  const routing = config.aiModelRouting !== false;
  if (routing && tier === "complex") {
    return config.aiModelIrac ?? config.aiModelProblem ?? config.aiModel;
  }
  if (routing && tier === "simple") return config.aiModelSimple ?? config.aiModel;
  if (mode === "exam_answer") return config.aiModelIrac ?? config.aiModel;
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
  if (
    /^(?:openai\/gpt-oss|qwen\/qwen3|meta-llama\/|llama-|mixtral-|allam-)/i.test(m) &&
    (config.groqApiKey || config.aiProvider === "groq")
  ) {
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
  "Advise",
  "Explain",
  "Discuss",
  "Analyze",
  "Analyse",
  "Evaluate",
  "Consider",
  "The",
  "This",
  "That",
  "These",
  "Those",
  "When",
  "After",
  "Before",
  "Meanwhile",
  "However",
  "Although",
  "Because",
  "Since",
  "While",
  "Where",
  "What",
  "Which",
  "Under",
  "Section",
  "Article",
  "Constitution",
  "Act",
  "Kenya",
  "Kenyan",
  "Republic",
  "State",
  "Court",
  "High",
  "Supreme",
  "Appeal",
  "County",
  "Parliament",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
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
    const isDefendant =
      /\b(shop|store|company|ltd|limited|employer|authority|government|ministry|police|hospital|school|placed|refused|passed|enacted|arrested|charged)\b/.test(
        joined,
      );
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
          .filter(
            (w) =>
              w.length >= 4 &&
              ![
                "that",
                "this",
                "with",
                "from",
                "were",
                "have",
                "they",
                "their",
                "them",
                "when",
                "after",
                "later",
                "advise",
                "what",
              ].includes(w),
          ),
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
          issue:
            matched?.issue ?? "Whether the stated facts give rise to legal liability or rights.",
          query_terms: extractTerms(q),
        },
      ],
    };
  }

  const issues = claimants.map((p) => {
    const partyText =
      Array.isArray(p.key_facts) && p.key_facts.length > 0
        ? p.key_facts.join(" ")
        : (p.context ?? q);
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
  const tag = String(issue?.doctrine_tag ?? "")
    .toLowerCase()
    .trim();
  if (!tag) return null;
  const slug = tag.replace(/_/g, "-");
  const pool =
    unitId && unitId !== "all" ? allTopics.filter((t) => t.unitId === unitId) : allTopics;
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
        ...String(issue?.doctrine_name ?? "")
          .toLowerCase()
          .split(/\W+/),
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
    .replace(/[_-]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const terms = [
    ...new Set(
      [
        ...tagWords,
        ...(issue.query_terms ?? []).flatMap((q) =>
          String(q).toLowerCase().replace(/[_-]+/g, " ").split(/\s+/),
        ),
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
    const hay =
      `${s.id} ${s.title} ${s.shortLabel} ${s.principle ?? ""} ${s.ratio ?? ""} ${s.excerpt ?? ""}`.toLowerCase();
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
export function runCompletenessCheck({
  facts,
  spottedIssues,
  draft,
  sources = [],
  issuesWithCoverage = [],
}) {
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
    (p) =>
      p.role !== "seller" &&
      p.role !== "defendant" &&
      p.role !== "respondent" &&
      p.role !== "witness",
  );
  for (const c of claimants) {
    const nameLower = String(c.name).toLowerCase();
    const matchingSection = sections.find((s) =>
      String(s.party ?? "")
        .toLowerCase()
        .includes(nameLower),
    );
    if (!matchingSection) {
      problems.push(`Missing section for party "${c.name}".`);
      continue;
    }

    // Verify key facts for this party appear in their section
    const keyFacts = Array.isArray(c.key_facts) ? c.key_facts : c.context ? [c.context] : [];
    const secText =
      `${matchingSection.issue ?? ""} ${matchingSection.application ?? ""} ${matchingSection.counter_argument ?? ""} ${matchingSection.conclusion ?? ""}`.toLowerCase();
    for (const kf of keyFacts) {
      const tokens =
        String(kf)
          .toLowerCase()
          .match(/\b(?:\d+|#\d+|half[- ]price|refund|cheaper|bonus)\b/g) ?? [];
      for (const tok of tokens) {
        // Years and one- or two-digit numbers (days, dates, "1") are not facts a section must repeat.
        if (/^\d{1,2}$/.test(tok) || /^(?:19|20)\d{2}$/.test(tok)) continue;
        const cleanTok = tok.replace(/^#/, "");
        if (!secText.includes(tok) && !secText.includes(cleanTok)) {
          problems.push(
            `Section for "${c.name}" omits key fact token "${tok}" from extracted facts.`,
          );
        }
      }
    }
  }

  for (const iss of spottedIssues ?? []) {
    const issParty = String(iss.party ?? "").toLowerCase();
    const issTag = String(iss.doctrine_tag ?? "").toLowerCase();
    // An issue with no covering authority is reported as a corpus gap, not as a missing section.
    const cov = issuesWithCoverage.find(
      (i) => String(i.doctrine_tag ?? "").toLowerCase() === issTag,
    );
    if (cov && cov.covered === false) continue;
    const mapped = sections.some(
      (s) =>
        (issTag && String(s.doctrine_tag ?? "").toLowerCase() === issTag) ||
        (issParty &&
          String(s.party ?? "")
            .toLowerCase()
            .includes(issParty)),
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
      // Match by doctrine tag first: several issues can share a party.
      const matchingIssue =
        issuesWithCoverage.find(
          (i) =>
            String(i.doctrine_tag ?? "").toLowerCase() ===
            String(sec.doctrine_tag ?? "").toLowerCase(),
        ) ??
        issuesWithCoverage.find(
          (i) => String(i.party ?? "").toLowerCase() === String(sec.party ?? "").toLowerCase(),
        );
      if (
        matchingIssue &&
        Array.isArray(matchingIssue.coveringSources) &&
        matchingIssue.coveringSources.length > 0
      ) {
        const allowed = new Set(
          [...matchingIssue.coveringSources, ...(matchingIssue.relatedSources ?? [])].map(
            (s) => s.id,
          ),
        );
        for (const id of sec.authority_ids ?? []) {
          if (!allowed.has(id)) {
            problems.push(
              `Section "${sec.party}: ${sec.doctrine}" includes authority "${id}" not retrieved for that issue.`,
            );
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
      .map((s) => {
        const pubCite = formatPublicCitation(s.citation);
        return `- **${s.title}**${pubCite ? ` (${pubCite})` : ""}: ${s.principle ?? s.ratio ?? s.excerpt}`;
      })
      .join("\n");

    return {
      party: item.party,
      doctrine: item.doctrine_name,
      doctrine_tag: item.doctrine_tag,
      covered: true,
      issue: item.issue,
      rule: summaries,
      authority_ids: item.coveringSources.map((s) => s.id),
      application:
        "AI unavailable: showing retrieved source summaries only. Could not generate a full IRAC analysis.",
      counter_argument: "",
      conclusion:
        "Could not generate a full analysis — review the verified sources above with your lecturer.",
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
    const rawParty = String(sec.party ?? "").trim();
    const rawDoctrine = String(sec.doctrine ?? "").trim();
    const isGenericParty = /^(claimant|plaintiff|defendant|respondent|appellant|applicant|petitioner|party)$/i.test(
      rawParty,
    );
    const heading =
      rawParty &&
      !isGenericParty &&
      rawParty.toLowerCase() !== rawDoctrine.toLowerCase()
        ? `## ${rawParty}: ${rawDoctrine}`
        : `## ${rawDoctrine || rawParty}`;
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
    const allowedIds = new Set(sec.authority_ids ?? []);
    const authRefs = (sec.authority_ids ?? [])
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((s, idx) => {
        const pubCite = formatPublicCitation(s.citation);
        return `[${idx + 1}] ${s.title}${pubCite ? ` (${pubCite})` : ""}`;
      })
      .join("; ");

    const caseBullets = Array.isArray(sec.case_authorities)
      ? sec.case_authorities
          .filter(
            (ca) =>
              ca &&
              typeof ca === "object" &&
              ca.facts &&
              ca.holding &&
              (!ca.authority_id || (byId.has(ca.authority_id) && allowedIds.has(ca.authority_id))),
          )
          .map((ca) => {
            const src = ca.authority_id ? byId.get(ca.authority_id) : null;
            const pubCite = src ? formatPublicCitation(src.citation) : null;
            const label = src
              ? `${src.title}${pubCite ? ` (${pubCite})` : ""}`
              : String(ca.case_name ?? "").trim();
            if (!label) return null;
            return `- **${label}** — *Facts:* ${String(ca.facts).trim()} *Holding:* ${String(ca.holding).trim()}`;
          })
          .filter(Boolean)
      : [];

    blocks.push(
      [
        heading,
        `**Issue:** ${sec.issue}`,
        `**Rule:** ${sec.rule}${authRefs ? ` *Authorities: ${authRefs}.*` : ""}`,
        caseBullets.length ? `**Key Cases (Facts & Holdings):**\n${caseBullets.join("\n")}` : null,
        `**Application:** ${sec.application}`,
        sec.counter_argument ? `**Exception / Counter-argument:** ${sec.counter_argument}` : null,
        `**Conclusion:** ${sec.conclusion}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
    );
  }

  blocks.push(
    "_Educational legal study aid only — not a substitute for professional legal advice._",
  );
  return blocks.join("\n\n");
}
