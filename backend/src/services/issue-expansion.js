/**
 * Per-issue retrieval helpers for problem questions.
 *
 *  - detectSupplementaryIssues: fact patterns that point to a doctrine the issue spotter may have
 *    skipped (a counter-offer, a posted acceptance, an advertisement...). Each carries a retrieval
 *    query; the pipeline only keeps it when the corpus actually has a source for it.
 *  - relatedSourcesForIssue: authorities retrieved for another issue (or reached through the
 *    citation graph) that are still relevant to this one, so the model may use them there.
 *  - pickGraphNeighbours: authorities cited by, or citing, the retrieved cases that are worth adding.
 *
 * Everything here is deterministic and cheap; no model calls.
 */

const STOPWORDS = new Set(
  (
    "a an and are as at be been but by can could did do does for from had has have he her his if in " +
    "into is it its may might must no not of on or our she should so than that the their them then " +
    "there these they this those to was we were what when where which who will with would you your " +
    "whether issue court case law legal party parties advise"
  ).split(/\s+/),
);

/** @param {string} text */
function words(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOPWORDS.has(w))
    .map((w) => w.replace(/(ing|ed|es|s)$/, ""));
}

/**
 * Share of `a`'s distinct content words that appear in `b`.
 * @param {string} a
 * @param {string} b
 */
export function termOverlap(a, b) {
  const aw = [...new Set(words(a))];
  if (!aw.length) return 0;
  const bw = new Set(words(b));
  return aw.filter((w) => bw.has(w)).length / aw.length;
}

const MONEY = /(?:kshs?\.?|kes|ksh|usd|\$|£|€)\s*[\d][\d,]*(?:\.\d+)?/gi;

/**
 * @typedef {{ key: string, doctrine_tag: string, doctrine_name: string, issue: string,
 *   query: string, covers: RegExp, test: (q: string) => boolean }} Detector
 * @type {Detector[]}
 */
const DETECTORS = [
  {
    key: "counter_offer",
    doctrine_tag: "counter_offer",
    doctrine_name: "Counter-offer",
    issue: "Whether a reply proposing different terms rejected, and so ended, the earlier offer.",
    query: "counter-offer terminates the original offer Hyde v Wrench",
    covers: /counter|hyde/i,
    test: (q) =>
      new Set((q.match(MONEY) ?? []).map((m) => m.replace(/\D/g, ""))).size >= 2 &&
      /\boffer(ed|ing|s)?\b/i.test(q),
  },
  {
    key: "revocation_third_party",
    doctrine_tag: "revocation_by_third_party",
    doctrine_name: "Revocation learned from a third party",
    issue:
      "Whether an offer is revoked when the offeree learns of the offeror's act from someone else.",
    query: "revocation of offer communicated by a third party Dickinson v Dodds",
    covers: /revo|dickinson|withdr/i,
    test: (q) =>
      /\b(told|informed|heard|learn(t|ed)|found out)\b/i.test(q) &&
      /\b(sold|bought|purchas|withdr|revok)/i.test(q),
  },
  {
    key: "postal_rule",
    doctrine_tag: "postal_rule",
    doctrine_name: "Postal rule of acceptance",
    issue: "Whether and when an acceptance sent by post takes effect.",
    query: "postal rule acceptance complete on posting Adams v Lindsell Henthorn v Fraser",
    covers: /postal|post\b|adams|henthorn/i,
    test: (q) => /\b(post(ed|ing)?|letter|telegram|mail(ed)?)\b/i.test(q) && /\baccept/i.test(q),
  },
  {
    key: "option_period",
    doctrine_tag: "revocation_before_deadline",
    doctrine_name: "Offer stated to stay open",
    issue: "Whether an offeror may revoke an offer despite promising to keep it open.",
    query: "offer promised to remain open can be revoked without consideration Routledge v Grant",
    covers: /routledge|deadline|open until|keep.*open|revocation/i,
    test: (q) =>
      /\b(open until|remain open|stay open|keep (it|the offer) open|valid until|until (monday|tuesday|wednesday|thursday|friday|saturday|sunday|noon))\b/i.test(
        q,
      ),
  },
  {
    key: "invitation_to_treat",
    doctrine_tag: "invitation_to_treat",
    doctrine_name: "Advertisement or display: offer or invitation to treat",
    issue: "Whether an advertisement or display is an offer or only an invitation to treat.",
    query: "advertisement invitation to treat Partridge v Crittenden Fisher v Bell",
    covers: /invitation|partridge|advert/i,
    test: (q) =>
      /\b(advertis(ed|ement|ing)|window display|price tag|catalogue|displayed)\b/i.test(q),
  },
  {
    key: "past_consideration",
    doctrine_tag: "past_consideration",
    doctrine_name: "Past consideration",
    issue: "Whether a promise made after the act was done is supported by consideration.",
    query: "past consideration is no consideration Roscorla v Thomas",
    covers: /past consideration|roscorla/i,
    test: (q) =>
      /\b(without being asked|had already|afterwards|after (he|she|they) (had )?(finished|completed|done|repaired))\b/i.test(
        q,
      ) && /\bpromis/i.test(q),
  },
];

/**
 * Doctrines the facts point to that no already-spotted issue covers.
 * @param {string} question
 * @param {Array<{ doctrine_tag?: string, doctrine_name?: string, issue?: string }>} spotted
 */
export function detectSupplementaryIssues(question, spotted = []) {
  const q = String(question ?? "");
  const have = spotted
    .map((i) => `${i.doctrine_tag ?? ""} ${i.doctrine_name ?? ""} ${i.issue ?? ""}`)
    .join(" ");
  return DETECTORS.filter((d) => d.test(q) && !d.covers.test(have)).map((d) => ({
    key: d.key,
    doctrine_tag: d.doctrine_tag,
    doctrine_name: d.doctrine_name,
    issue: d.issue,
    query: d.query,
  }));
}

/** @param {any} issue */
export function issueText(issue) {
  return [
    issue.doctrine_name,
    String(issue.doctrine_tag ?? "").replace(/_/g, " "),
    issue.issue,
    ...(issue.query_terms ?? []),
  ]
    .filter(Boolean)
    .join(" ");
}

/** @param {any} s */
function sourceText(s) {
  return [s.title, s.shortLabel, s.principle, s.ratio, s.excerpt].filter(Boolean).join(" ");
}

/**
 * Sources retrieved for other issues, or reached through the citation graph, that are relevant to
 * this issue. They are allowed as authorities for it in addition to its own covering sources.
 * @param {{ issue: any, coveringIds: Set<string>, pool: any[], neighbourIds?: Set<string>, max?: number }} input
 */
export function relatedSourcesForIssue({
  issue,
  coveringIds,
  pool,
  neighbourIds = new Set(),
  max = 4,
}) {
  const text = issueText(issue);
  return pool
    .filter((s) => !coveringIds.has(s.id) && !String(s.id).startsWith("doctrine-"))
    .map((s) => ({
      s,
      score: termOverlap(text, sourceText(s)) + (neighbourIds.has(s.id) ? 0.15 : 0),
    }))
    .filter((x) => x.score >= 0.2)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.s);
}

/**
 * Authorities one citation away from the retrieved cases that are relevant to some issue.
 * @param {{ briefs: any[], allSources: any[], haveIds: Set<string>, issues: any[], cap?: number }} input
 */
export function pickGraphNeighbours({ briefs, allSources, haveIds, issues, cap = 3 }) {
  const neighbourIds = new Set();
  for (const b of briefs ?? []) {
    for (const id of [...(b.citedAuthorities ?? []), ...(b.citedBy ?? [])]) {
      if (!haveIds.has(id)) neighbourIds.add(id);
    }
  }
  const texts = issues.map(issueText);
  return allSources
    .filter((s) => neighbourIds.has(s.id) && !String(s.id).startsWith("doctrine-"))
    .map((s) => ({
      s,
      score: Math.max(0, ...texts.map((t) => termOverlap(t, sourceText(s)))),
    }))
    .filter((x) => x.score >= 0.2)
    .sort((a, b) => b.score - a.score)
    .slice(0, cap)
    .map((x) => x.s);
}

// Case reports phrase the same point differently from exam questions ("withdrew" vs "revoked").
// A second query with the report-style wording finds authorities the first one misses.
const REPORT_STYLE = [
  [/\brevo(?:ke|ked|cation|king)\b/i, "offer withdrawn before acceptance"],
  [
    /\b(?:deadline|open until|remain open|time limit)\b/i,
    "offer stated to remain open for a period",
  ],
  [/\bpost(?:ed|al|ing)?\b/i, "acceptance posted letter"],
];

export function reportStyleQuery(issue) {
  const text = issueText(issue);
  const extra = REPORT_STYLE.filter(([re]) => re.test(text)).map(([, q]) => q);
  return extra.length ? extra.join(" ") : null;
}

const GENERIC_TAGS = new Set(["general_legal_issue", "general", "other", "unknown"]);
const JUNK_PARTY = /^(on|in|at|by|to|you|your|ksh|kshs|kes|the|a|an|his|her|their)\b|\d/i;
const ORG_WORDS = /\b(campus|university|college|school|exam|cat|jkuat|faculty|department)\b/i;

/** True when a "party" is a real person or entity name, not a fragment like "On Monday Philip". */
export function isRealPartyName(name) {
  const n = String(name ?? "").trim();
  if (n.length < 2 || n.split(/\s+/).length > 4) return false;
  return !JUNK_PARTY.test(n) && !ORG_WORDS.test(n);
}

/**
 * The fact-extraction and issue-spotting models sometimes invent parties ("On Monday Philip",
 * "Ksh", "You") and off-topic issues. Those then make the completeness check demand sections that
 * make no sense. Keep real parties, demote bystanders to "witness" (kept in the facts, not required
 * to have a section), and drop issues that name a junk party or carry a generic tag.
 */
export function sanitizeProblemAnalysis(facts, issues) {
  const keptIssues = (issues ?? []).filter(
    (i) =>
      isRealPartyName(i.party) && !GENERIC_TAGS.has(String(i.doctrine_tag ?? "").toLowerCase()),
  );
  const issueParties = new Set(
    keptIssues.map((i) =>
      String(i.party ?? "")
        .trim()
        .toLowerCase(),
    ),
  );
  const parties = (facts?.parties ?? [])
    .filter((p) => isRealPartyName(p.name))
    .map((p) => {
      const role = String(p.role ?? "").toLowerCase();
      const isOpponent = ["seller", "defendant", "respondent"].includes(role);
      const hasIssue = issueParties.has(
        String(p.name ?? "")
          .trim()
          .toLowerCase(),
      );
      // The spotter only names an issue for a seller/defendant when the question asks to advise
      // them, so such a party is a legitimate subject, not an "improperly treated" claimant.
      if (isOpponent && hasIssue) return { ...p, role: "claimant" };
      return isOpponent || hasIssue ? p : { ...p, role: "witness" };
    });
  return { facts: { ...(facts ?? {}), parties }, issues: keptIssues };
}

/**
 * A spotted issue can name a doctrine the facts clearly raise (e.g. an advertisement) yet end up with
 * no sources, and the supplementary step skips it because "an issue already covers it". Find those so
 * the doctrine's own query can be run for them.
 *
 * @param {string} question
 * @param {Array<{ iss: any, issSources: any[] }>} entries
 */
export function issuesNeedingBoost(question, entries) {
  const q = String(question ?? "");
  const out = [];
  for (const d of DETECTORS) {
    if (!d.test(q)) continue;
    const entry = entries.find(
      (e) =>
        (e.issSources?.length ?? 0) === 0 &&
        d.covers.test(
          `${e.iss.doctrine_tag ?? ""} ${e.iss.doctrine_name ?? ""} ${e.iss.issue ?? ""}`,
        ),
    );
    if (entry) out.push({ entry, query: d.query });
  }
  return out;
}
