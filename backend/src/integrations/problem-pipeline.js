export const PROMPT_VERSION = "v3-problem-irac-fidelity";
export const PIPELINE_VERSION = "v3-fact-issue-completeness-critic";

export const PROBLEM_SYSTEM_PROMPT = [
  "You are Onus AI, a Kenyan legal education study assistant.",
  "Use IRAC (Issue, Rule, Application, Conclusion) per party and per issue. Format each section heading as '<Party>: <Doctrine>' (e.g., 'Kim: Mere Puff / Invitation to Treat').",
  "Apply the rule to the extracted facts exactly as given; never alter names, genders/pronouns, dates, amounts, customer numbers (e.g., customer #9), or the chronological sequence of events.",
  "Never treat a seller or defendant (such as a shop or employer) as a claimant.",
  "Where the facts state a decisive detail (e.g., Molly was customer #9 in a first-10-customers offer), state the legal conclusion directly rather than hedging with 'if'.",
  "Where the law has an exception or a counter-argument (for example, Lampleigh v Brathwait / Pao On on prior-requested past consideration, or an advert as a unilateral offer under Carlill v Carbolic Smoke Ball Co.), state the exception or counter-argument explicitly and identify which specific facts would decide it.",
  "List ONLY the authority_ids specifically used for that issue under each section.",
  "Do not add generic 'key doctrinal points' lists. No filler.",
  "Kenyan context: note that English common law applies in Kenya through s.2(1) of the Law of Contract Act (Cap. 23), and cite Kenyan statutes only if they appear in the retrieved sources.",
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
  if (/\badvise\b|\blegal position\b|\bdiscuss the rights\b|\bliable\b/i.test(q) && q.length >= 60) {
    return true;
  }
  const sentences = q.split(/[.!?]+/).filter((s) => s.trim().length > 10);
  const properNames = q.match(/\b[A-Z][a-z]{2,}\b/g) ?? [];
  const uniqueNames = new Set(properNames.filter((w) => !["The", "This", "That", "Advise", "What", "When", "Where", "Under", "Kenya", "Kenyan", "Section", "Article", "Act"].includes(w)));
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
  if (provider !== "openai" && provider !== "openrouter") {
    return "grounded-retrieval-v1";
  }
  if (isProblem) return config.aiModelProblem ?? config.aiModel;
  if (mode === "exam_answer") return config.aiModelIrac ?? config.aiModel;
  if (mode === "moot") return config.aiModelMoot ?? config.aiModel;
  return config.aiModelSimple ?? config.aiModel;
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

/**
 * Deterministic fact extraction fallback (also used when AI_PROVIDER=grounded).
 * Preserves party names, pronouns, amounts, and chronological sequence.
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
  const stopNames = new Set([
    "Advise", "The", "This", "That", "When", "After", "Before", "Meanwhile", "However",
    "Shop", "Manager", "Cashier", "Supermarket", "Kenya", "Kenyan",
    "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
    "Meanwhile", "Explain", "JKUAT", "LSC", "Aug", "Trendy", "Styles",
  ]);

  // Detect multi-word shop/business names (e.g., "Trendy Styles") as seller/defendant
  const shopMatch = q.match(/\b([A-Z][a-z]+\s+[A-Z][a-z]+)(?:'s)?\s+(?:advert|shop|store|supermarket|placed|refused)/);
  if (shopMatch?.[1]) {
    const sellerName = shopMatch[1].trim();
    seen.add(sellerName);
    parties.push({ name: sellerName, pronoun: "it/its", role: "seller", context: shopMatch[0] });
  }

  for (const s of sentences) {
    const matches = s.match(/\b[A-Z][a-z]{2,}\b/g) ?? [];
    for (const name of matches) {
      if (stopNames.has(name) || seen.has(name)) continue;
      seen.add(name);
      const lowerS = s.toLowerCase();
      let pronoun = "they/them";
      if (/\b(her|she|hers)\b/.test(lowerS)) pronoun = "she/her";
      else if (/\b(his|he|him)\b/.test(lowerS)) pronoun = "he/him";

      let role = "claimant";
      if (/\b(employee|worked|overtime|staff|manager promised)\b/.test(lowerS)) role = "employee";
      else if (/\b(customer|bought|discount|refund|cheaper|9th|#9)\b/.test(lowerS)) role = "customer";
      else if (/\b(shop|supermarket|advert|seller|store)\b/.test(lowerS) && !/\b(customer|bought|was among)\b/.test(lowerS)) {
        role = "seller";
      }

      parties.push({ name, pronoun, role, context: s });
    }
  }

  const amounts = q.match(/(?:KES|Kshs?|USD|GBP|£|\$)\s?[\d,]+(?:\.\d+)?|\bhalf[- ]price\b|\bfirst \d+ customers\b|\bcustomer\s*#?\d+\b|\b\d+th customer\b/gi) ?? [];
  const dates = q.match(/\b(?:\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{2,4}|\d{4})\b/gi) ?? [];
  const events = sentences.map((s, idx) => ({
    order: idx + 1,
    summary: s,
  }));

  return { parties, dates, amounts, events };
}

/**
 * Deterministic issue-spotting fallback using legal pattern rules.
 *
 * @param {string} question
 * @param {any} facts
 */
export function spotIssuesDeterministic(question, facts) {
  const q = String(question ?? "");
  const issues = [];
  const partyNames = (facts?.parties ?? [])
    .filter((p) => p.role !== "seller" && p.role !== "defendant")
    .map((p) => p.name);

  if (/extremely low prices|lowest prices|best in town|finest/i.test(q)) {
    const party =
      findPartyNear(q, partyNames, /refund|cheaper|cheapest|expecting/i) ??
      findPartyNear(q, partyNames, /extremely low prices|lowest prices/i) ??
      "Claimant 1";
    issues.push({
      party,
      doctrine_tag: "mere_puff",
      doctrine_name: "Mere Puff / Invitation to Treat",
      issue: `Whether the promotional statement ("extremely low prices") creates a binding contractual term or actionable misrepresentation for ${party}.`,
      query_terms: ["mere puff", "puffery", "invitation to treat", "misrepresentation", "extremely low prices"],
    });
  }

  if (/first \d+ customers|half[- ]price|reward|advert/i.test(q)) {
    const party =
      findPartyNear(q, partyNames, /cashier|refused|discount|half[- ]price/i) ??
      findPartyNear(q, partyNames, /first \d+/i) ??
      "Claimant 2";
    issues.push({
      party,
      doctrine_tag: "unilateral_offer",
      doctrine_name: "Invitation to Treat vs Unilateral Offer",
      issue: `Whether the advertisement promising half-price to the first 10 customers was an invitation to treat or a binding unilateral offer accepted by ${party}.`,
      query_terms: ["unilateral offer", "carlill", "invitation to treat", "partridge", "boots", "first 10 customers"],
    });
  }

  if (/after\b.*\b(work|done|completed|performed|helped|cleaned)|bonus\b.*\b(after|later)|promise\b.*\bafter|promised\s+(?:her|him)\s+a?\s*bonus/i.test(q)) {
    const party =
      findPartyNear(q, partyNames, /bonus|overtime|employee|helpfulness/i) ??
      findPartyNear(q, partyNames, /work|manager/i) ??
      "Claimant 3";
    issues.push({
      party,
      doctrine_tag: "past_consideration",
      doctrine_name: "Past Consideration & Prior-Request Exception",
      issue: `Whether the promise of a bonus made after ${party} had already completed the work is enforceable or fails as past consideration.`,
      query_terms: ["past consideration", "re mcardle", "lampleigh", "pao on", "roscorla", "promissory estoppel", "high trees"],
    });
  }

  if (issues.length === 0) {
    issues.push({
      party: partyNames[0] ?? "Claimant",
      doctrine_tag: "general_contract_formation",
      doctrine_name: "Contract Formation & Enforceability",
      issue: "Whether a legally enforceable contract was formed on the stated facts.",
      query_terms: q.split(/\s+/).slice(0, 12),
    });
  }

  return { issues };
}

/**
 * Find the party name closest to a regex match in the question.
 * @param {string} q
 * @param {string[]} names
 * @param {RegExp} pattern
 */
function findPartyNear(q, names, pattern) {
  const sentences = q.split(/(?<=[.!?])\s+/);
  for (const s of sentences) {
    if (pattern.test(s)) {
      const hit = names.find((n) => new RegExp(`\\b${n}\\b`).test(s));
      if (hit) return hit;
    }
  }
  return null;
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
  const aliasMap = {
    mere_puff: "invitation-to-treat",
    puff: "invitation-to-treat",
    invitation_to_treat: "invitation-to-treat",
    unilateral_offer: "invitation-to-treat",
    past_consideration: "past-consideration",
    intention_to_create_legal_relations: "intention-to-create-legal-relations",
  };
  const targetId = aliasMap[tag] ?? slug;
  const pool = unitId && unitId !== "all" ? allTopics.filter((t) => t.unitId === unitId) : allTopics;
  const searchPool = pool.length > 0 ? pool : allTopics;

  return (
    searchPool.find((t) => t.id === targetId || t.id === slug) ??
    searchPool.find((t) => t.id.includes(slug) || t.title.toLowerCase().includes(tag.replace(/_/g, " "))) ??
    null
  );
}

/**
 * Deterministic completeness check: every claimant party from extracted facts must appear
 * in a section heading, every spotted issue must map to an output section, and seller/defendant
 * parties must never be treated as claimants.
 *
 * @param {{ facts: any, spottedIssues: any[], draft: any }} input
 */
export function runCompletenessCheck({ facts, spottedIssues, draft }) {
  const problems = [];
  const sections = Array.isArray(draft?.sections) ? draft.sections : [];

  const sellerNames = new Set(
    (facts?.parties ?? [])
      .filter((p) => p.role === "seller" || p.role === "defendant")
      .map((p) => String(p.name).toLowerCase()),
  );

  for (const sec of sections) {
    const secParty = String(sec.party ?? "").toLowerCase();
    if (sellerNames.has(secParty)) {
      problems.push(`Seller/defendant "${sec.party}" was improperly treated as a claimant.`);
    }
  }

  const claimants = (facts?.parties ?? []).filter(
    (p) => p.role !== "seller" && p.role !== "defendant",
  );
  for (const c of claimants) {
    const nameLower = String(c.name).toLowerCase();
    const hasHeading = sections.some((s) =>
      String(s.party ?? "").toLowerCase().includes(nameLower),
    );
    if (!hasHeading) {
      problems.push(`Missing section for party "${c.name}".`);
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

  return { passed: problems.length === 0, problems };
}

/**
 * Match retrieved sources to a specific issue/doctrine tag to determine coverage.
 *
 * @param {{ doctrine_tag: string, doctrine_name?: string, issue: string, query_terms?: string[] }} issue
 * @param {any[]} sources
 */
export function findCoveringSourcesForIssue(issue, sources) {
  const terms = [
    ...new Set(
      [
        ...String(issue.doctrine_tag ?? "").replace(/_/g, " ").split(/\s+/),
        ...(issue.query_terms ?? []).flatMap((q) => String(q).split(/\s+/)),
      ]
        .map((t) => t.toLowerCase().trim())
        .filter((t) => t.length >= 3),
    ),
  ];

  const minHits = terms.length >= 3 ? 2 : 1;
  return sources.filter((s) => {
    const hay = `${s.id} ${s.title} ${s.shortLabel} ${s.principle ?? ""} ${s.ratio ?? ""} ${s.excerpt ?? ""}`.toLowerCase();
    let hits = 0;
    for (const term of terms) {
      if (new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(hay)) {
        hits += 1;
      }
    }
    return hits >= minHits && s.id !== "lca-s2";
  });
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
    const validIds = rawIds.filter((id) => retrievedIds.has(id));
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
 * Deterministic grounded builder for problem questions when no external LLM is used.
 *
 * @param {{
 *   question: string,
 *   unitId: string,
 *   facts: any,
 *   issuesWithCoverage: Array<{ party: string, doctrine_tag: string, doctrine_name: string, issue: string, covered: boolean, coveringSources: any[] }>,
 *   sources: any[]
 * }} input
 */
export function buildProblemAnswerDeterministic({ facts, issuesWithCoverage, sources }) {
  const sourceIds = new Set(sources.map((s) => s.id));
  const hasLca = sourceIds.has("lca-s2");

  const sections = issuesWithCoverage.map((item) => {
    if (!item.covered || item.coveringSources.length === 0) {
      return {
        party: item.party,
        doctrine: item.doctrine_name,
        doctrine_tag: item.doctrine_tag,
        covered: false,
        issue: item.issue,
        rule: "Not covered by the verified corpus yet.",
        authority_ids: [],
        application: `No verified source in the current corpus covers **${item.doctrine_name}**.`,
        counter_argument: "",
        conclusion: "Not covered by the verified corpus yet — cannot state a verified conclusion.",
        confidence: "low",
      };
    }

    const ids = item.coveringSources.map((s) => s.id);
    if (hasLca && !ids.includes("lca-s2")) ids.push("lca-s2");

    if (item.doctrine_tag === "mere_puff") {
      return {
        party: item.party,
        doctrine: "Mere Puff / Invitation to Treat",
        doctrine_tag: item.doctrine_tag,
        covered: true,
        issue: item.issue,
        rule:
          "Under s.2(1) of the Law of Contract Act (Cap. 23), English common law applies. Vague, exaggerated promotional claims ('extremely low prices') are mere puffs and create neither a binding offer nor an actionable misrepresentation. General shop advertisements are invitations to treat (Partridge v Crittenden; Pharmaceutical Society v Boots Cash Chemists).",
        authority_ids: ids,
        application: `${item.party} relied on a general promotional phrase ('extremely low prices') rather than a specific, verifiable promise. Unlike Carlill v Carbolic Smoke Ball Co., no definite terms or objective guarantee accompanied that slogan.`,
        counter_argument:
          "Only if the shop made a concrete, falsifiable statement of existing fact (not vague puffery) could misrepresentation arise.",
        conclusion: `${item.party} has no contractual claim or right to a refund based on the 'extremely low prices' slogan.`,
        confidence: "high",
      };
    }

    if (item.doctrine_tag === "unilateral_offer") {
      const hasCustomer9 = /\b(customer\s*#?9|9th customer)\b/i.test(
        `${facts?.amounts?.join(" ") ?? ""} ${facts?.events?.map((e) => e.summary).join(" ") ?? ""}`,
      );
      return {
        party: item.party,
        doctrine: "Invitation to Treat vs Unilateral Offer",
        doctrine_tag: item.doctrine_tag,
        covered: true,
        issue: item.issue,
        rule:
          "Under s.2(1) of the Law of Contract Act (Cap. 23), shop advertisements and displays are ordinarily invitations to treat (Partridge v Crittenden; Pharmaceutical Society v Boots Cash Chemists). However, an advertisement that makes a clear, definite promise to a specific capped group upon performance of a condition can constitute a binding unilateral offer (Carlill v Carbolic Smoke Ball Co.).",
        authority_ids: ids,
        application: hasCustomer9
          ? `The advert promised half-price specifically to the 'first 10 customers'. Because the group is capped and the terms are definite, ${item.party}—as customer #9—accepted a unilateral offer by performance when she presented herself to purchase.`
          : `The advert promised half-price specifically to the 'first 10 customers'. Because the group is capped and the terms are definite, ${item.party} accepted a unilateral offer by performance if she was among the first 10 customers.`,
        counter_argument:
          `The shop may argue under Partridge v Crittenden and Boots ([1953] 1 QB 401) that an advert or display is merely an invitation to treat until acceptance at the till; the deciding facts are whether the 'first 10 customers' wording showed clear intent to be bound and whether ${item.party} was within the first 10.`,
        conclusion: hasCustomer9
          ? `${item.party} was customer #9, so she accepted the unilateral offer by performance and is entitled to the half-price discount (or to recover the price difference), subject to the invitation-to-treat counter-argument.`
          : `${item.party} is likely entitled to the half-price discount if ${item.party} was among the first 10 customers, subject to the invitation-to-treat counter-argument.`,
        confidence: hasCustomer9 ? "high" : "medium",
      };
    }

    if (item.doctrine_tag === "past_consideration") {
      const partyObj = (facts?.parties ?? []).find((p) => p.name === item.party);
      const objPronoun = partyObj?.pronoun === "he/him" ? "him" : "her";
      const possPronoun = partyObj?.pronoun === "he/him" ? "his" : "her";
      return {
        party: item.party,
        doctrine: "Past Consideration & Prior-Request Exception",
        doctrine_tag: item.doctrine_tag,
        covered: true,
        issue: item.issue,
        rule:
          "Under s.2(1) of the Law of Contract Act (Cap. 23), past consideration is no consideration: a promise made after work is already completed is unenforceable (Re McArdle; Roscorla v Thomas). Under Lampleigh v Brathwait and Pao On v Lau Yiu Long, past work is valid consideration only if (1) done at the promisor's prior request, (2) both parties understood it would be remunerated, and (3) payment would have been enforceable if promised in advance. Promissory estoppel (High Trees) is a shield, not a sword, and cannot enforce a gratuitous bonus promise.",
        authority_ids: ids,
        application: `The manager promised ${item.party} a bonus AFTER ${item.party} had already completed ${possPronoun} work. Under Re McArdle, ${possPronoun} completed work is past consideration and 'helpfulness' is not sufficient consideration.`,
        counter_argument:
          `Exception (Lampleigh v Brathwait; Pao On v Lau Yiu Long): the bonus would be enforceable only if the manager had requested ${objPronoun} to do the extra work beforehand with a mutual understanding that ${item.party} would be paid for it. Promissory estoppel cannot be used by ${item.party} as a sword to sue for the bonus.`,
        conclusion: `${item.party}'s bonus promise is probably unenforceable as past consideration unless the facts show a prior request by the manager with an understanding of remuneration.`,
        confidence: "high",
      };
    }

    const primary = item.coveringSources[0];
    return {
      party: item.party,
      doctrine: item.doctrine_name,
      doctrine_tag: item.doctrine_tag,
      covered: true,
      issue: item.issue,
      rule: `${primary.principle ?? primary.ratio ?? primary.excerpt}`,
      authority_ids: ids,
      application: `Apply ${primary.title} (${primary.citation ?? "citation pending review"}) directly to the extracted facts for ${item.party}.`,
      counter_argument: "",
      conclusion: `Resolution depends on whether the facts satisfy the threshold in ${primary.title}.`,
      confidence: "medium",
    };
  });

  return { sections };
}

/**
 * Render validated structured problem-question JSON into clean IRAC markdown.
 *
 * @param {{ sections: any[] }} draft
 * @param {any[]} sources
 */
export function renderProblemDraftToMarkdown(draft, sources) {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const blocks = [];

  const uncovered = (draft.sections ?? []).filter((s) => !s.covered);
  if (uncovered.length > 0) {
    blocks.push(
      `> **Corpus Coverage Notice:** ${uncovered.length} issue(s) (${uncovered.map((u) => u.doctrine).join(", ")}) are not covered by the verified corpus yet and have been logged for review.`,
    );
  }

  for (const sec of draft.sections ?? []) {
    const header = `## ${sec.party}: ${sec.doctrine}`;
    if (!sec.covered) {
      blocks.push(
        `${header}\n**Status:** Not covered by the verified corpus yet.\n**Doctrine:** ${sec.doctrine}\n**Notice:** No verified authority in the corpus covers this issue, so no conclusion is stated.`,
      );
      continue;
    }

    const authLabels = (sec.authority_ids ?? [])
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((s) => `[${s.index}] ${s.title}${s.citation ? ` (${s.citation})` : ""}`)
      .join("; ");

    const parts = [
      header,
      `**Issue:** ${sec.issue}`,
      `**Rule:** ${sec.rule}${authLabels ? ` *Authorities: ${authLabels}.*` : ""}`,
      `**Application:** ${sec.application}`,
      sec.counter_argument ? `**Exception / Counter-argument:** ${sec.counter_argument}` : null,
      `**Conclusion:** ${sec.conclusion}`,
    ].filter(Boolean);

    blocks.push(parts.join("\n\n"));
  }

  blocks.push("_Educational legal study aid only — not a substitute for professional legal advice._");
  return blocks.join("\n\n");
}
