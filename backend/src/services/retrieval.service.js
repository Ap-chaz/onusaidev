import { createHash } from "node:crypto";

import { contentHash, dot } from "../integrations/embeddings.js";
import {
  COMPARATIVE_CUES,
  GENERIC_PARTY_WORDS,
  JURISDICTION_ALIASES,
  STOPWORDS,
  SWAHILI_PHRASES,
  SWAHILI_TERMS,
  SYNONYM_GROUPS,
  TREATMENT_CUES,
} from "../utils/legal-lexicon.js";

/**
 * Hybrid, jurisdiction-aware retrieval (Phase 2).
 *
 * Signals, fused with Reciprocal Rank Fusion:
 *   1. lexical   - BM25 over weighted fields, light stemming, legal synonyms, Kiswahili glossary
 *   2. semantic  - cosine similarity against stored multilingual embeddings (optional)
 *   3. fulltext  - MySQL FULLTEXT hits from the repository (optional)
 *   4. exact     - explicit statutory refs ("Art. 47", "s. 204") and law-report citations
 *
 * Relevance is decided per document (idf-weighted coverage of the question's content terms,
 * or cosine above a floor), never by a hard-coded list of "fictional" words. When nothing is
 * relevant the result is empty, so the tutor can honestly say the verified corpus does not
 * cover the question.
 */

export const DEFAULT_OPTIONS = Object.freeze({
  /** Minimum idf-weighted share of the question's core terms a document must contain. */
  minCoverage: 0.4,
  /** Share at which a direct source match is "strong" enough to join a topic's sources. */
  strongCoverage: 0.6,
  /** Cosine below this is not treated as semantically relevant. */
  semanticFloor: 0.6,
  /** Cosine at or above this is a strong semantic match. */
  semanticStrong: 0.7,
  rrfK: 60,
  /** Only the N most distinctive question terms decide coverage (long problem questions). */
  coreTerms: 8,
  /** Result caps. */
  maxSources: 3,
  maxComparativeSources: 6,
  perJurisdiction: 2,
  vectorTtlMs: 10 * 60 * 1000,
  briefTtlMs: 10 * 60 * 1000,
});

/** How much stronger an out-of-unit match must be to override the student's selected unit. */
const UNIT_OVERRIDE_MARGIN = 0.3;

const FIELD_WEIGHTS = { title: 3, mid: 2, body: 1 };
const BM25_K1 = 1.2;
// Legal sources vary hugely in length (a one-line statute vs a lecture-note excerpt), so length
// normalisation is eased and the lexical rank is additionally weighted by term coverage.
const BM25_B = 0.5;
const SYNONYM_WEIGHT = 0.5;

const AUTHORITY_PRIOR = {
  binding_kenya: 1,
  institutional_structure: 1,
  doctrinal_theory: 0.97,
  international_law: 0.9,
  received_common_law: 0.9,
  persuasive_comparative: 0.8,
};

const resolveTokens = (s) => String(s ?? "").replace(/\{\{([\w-]+)\}\}/g, (_m, id) => id);

/** Fold diacritics and lowercase. */
const fold = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const STEM_SUFFIXES = [
  "ations",
  "ation",
  "ences",
  "ence",
  "ances",
  "ance",
  "ments",
  "ment",
  "ities",
  "ity",
  "ious",
  "ively",
  "ive",
  "ings",
  "ing",
  "ions",
  "ion",
  "ents",
  "ent",
  "ants",
  "ant",
  "ally",
  "ual",
  "ual",
  "als",
  "al",
  "ies",
  "ied",
  "ed",
  "es",
  "ly",
  "s",
];

/**
 * Deliberately light stemmer, applied identically to documents and questions so that
 * "negligent"/"negligence" and "contractual"/"contract" meet.
 * @param {string} w
 */
export function stem(w) {
  if (/^\d/.test(w) || w.length < 5 || w === "original") return w;
  for (const suf of STEM_SUFFIXES) {
    if (w.endsWith(suf) && w.length - suf.length >= 4) return w.slice(0, -suf.length);
  }
  return w;
}

/** @param {string} text @returns {string[]} stemmed content tokens */
export function tokenize(text) {
  return fold(text)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => (w.length >= 3 || /^\d{2,}$/.test(w)) && !STOPWORDS.has(w))
    .map(stem);
}

/** Replace Kiswahili phrases/terms by their English retrieval terms. */
export function translateSwahili(text) {
  let out = fold(text);
  for (const [sw, en] of SWAHILI_PHRASES) out = out.replaceAll(sw, en);
  const words = out.split(/\s+/).flatMap((w) => {
    const bare = w.replace(/[^a-z0-9]/g, "");
    return SWAHILI_TERMS.has(bare) ? SWAHILI_TERMS.get(bare) : [w];
  });
  return words.join(" ");
}

/**
 * Normalised statutory references found in text: "Article 50(1)" -> "art:50",
 * "s. 204" -> "s:204", "Cap 23" -> "cap:23".
 * @param {string} text
 */
export function extractStatutoryRefs(text) {
  const refs = new Set();
  const re = /\b(art(?:icle)?s?|sec(?:tion)?s?|s|cap|chapter)\.?\s*(\d{1,4})[a-z]?/gi;
  for (const m of String(text ?? "").matchAll(re)) {
    const kind = /^art/i.test(m[1]) ? "art" : /^(cap|chapter)/i.test(m[1]) ? "cap" : "s";
    refs.add(`${kind}:${m[2]}`);
  }
  return refs;
}

/** Law-report style citations: "[1893] 1 QB 256", "[2017] eKLR". @param {string} text */
export function extractReportCitations(text) {
  const out = new Set();
  const re = /\[(\d{4})\]\s*(\d+\s+)?([A-Za-z.]+)(?:\s+(\d+))?/g;
  for (const m of String(text ?? "").matchAll(re)) {
    out.add(fold(m[0]).replace(/\s+/g, " ").trim());
  }
  return out;
}

/**
 * Jurisdictions a question mentions, as corpus codes.
 * @param {string} question
 * @returns {Set<string>}
 */
export function detectJurisdictions(question) {
  const q = ` ${fold(question)
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")} `;
  const found = new Set();
  for (const [code, aliases] of JURISDICTION_ALIASES) {
    if (aliases.some((a) => q.includes(` ${a} `))) found.add(code);
  }
  return found;
}

/** @param {number} n @param {number} df */
const idf = (n, df) => Math.log(1 + (n - df + 0.5) / (df + 0.5));

/**
 * @typedef {{ kind: "source" | "topic", id: string, unitId: string, raw: any,
 *   tf: Map<string, number>, len: number, titleTokens: Set<string>, refs: Set<string>,
 *   citations: Set<string>, text: string }} IndexedDoc
 */

/**
 * @param {Array<{ weight: number, text: string }>} fields
 * @returns {{ tf: Map<string, number>, len: number }}
 */
function weightedTermFreqs(fields) {
  const tf = new Map();
  let len = 0;
  for (const { weight, text } of fields) {
    for (const tok of tokenize(text)) {
      tf.set(tok, (tf.get(tok) ?? 0) + weight);
      len += weight;
    }
  }
  return { tf, len };
}

/** @param {any} s @param {any} [brief] */
function sourceFields(s, brief) {
  return [
    {
      weight: FIELD_WEIGHTS.title,
      text: `${s.id} ${s.title} ${s.shortLabel ?? ""} ${s.citation ?? ""} ${s.section ?? ""}`,
    },
    { weight: FIELD_WEIGHTS.mid, text: `${s.principle ?? ""} ${s.paragraphRef ?? ""}` },
    {
      weight: FIELD_WEIGHTS.body,
      text: `${s.ratio ?? ""} ${s.excerpt ?? ""} ${s.treatmentNote ?? ""}`,
    },
    ...(brief
      ? [
          {
            weight: FIELD_WEIGHTS.body,
            text: [
              brief.facts,
              brief.holding,
              brief.ratio ?? brief.ratioDecidendi,
              ...(Array.isArray(brief.issues) ? brief.issues : []),
            ]
              .filter(Boolean)
              .join(" "),
          },
        ]
      : []),
  ];
}

/** @param {any} t */
function topicFields(t) {
  return [
    { weight: FIELD_WEIGHTS.title, text: `${t.id} ${t.title}` },
    { weight: FIELD_WEIGHTS.mid, text: t.issue ?? "" },
    {
      weight: FIELD_WEIGHTS.body,
      text: `${resolveTokens(t.rule)} ${resolveTokens(t.application)}`,
    },
  ];
}

/**
 * Text embedded for each corpus row. Shared with `npm run db:embed:corpus` so the stored
 * content_hash always matches what retrieval recomputes.
 * @param {"source" | "brief" | "topic"} kind
 * @param {any} doc
 */
export function buildEmbeddingText(kind, doc) {
  if (kind === "source") {
    return [
      `${doc.title} (${doc.citation ?? ""}) [${doc.jurisdiction ?? "KE"}]`,
      doc.principle,
      doc.ratio,
      String(doc.excerpt ?? "").slice(0, 700),
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (kind === "brief") {
    return [
      `${doc.caseName ?? doc.title} (${doc.citation ?? ""})`,
      Array.isArray(doc.issues) ? doc.issues.join(" ") : "",
      doc.holding,
      doc.ratio ?? doc.ratioDecidendi,
      String(doc.facts ?? "").slice(0, 500),
    ]
      .filter(Boolean)
      .join("\n");
  }
  return [doc.title, doc.issue, resolveTokens(doc.rule)].filter(Boolean).join("\n");
}

/**
 * Parties named in "X v Y" within the question, reduced to distinctive tokens.
 * @param {string} question
 * @returns {string[][]} one token list per non-empty side, e.g. [["imaginary","2099"]]
 */
export function extractNamedCaseSides(question) {
  const word = "[A-Z][\\p{L}'’.&-]*";
  const party = `${word}(?:\\s+(?:(?:of|the|de|ex|parte|&)\\s+)?${word}){0,4}`;
  const re = new RegExp(`(${party})\\s+(?:v\\.?|vs\\.?|versus)\\s+(${party}(?:\\s+\\d{4})?)`, "gu");
  const m = re.exec(question);
  if (!m) return [];
  return [m[1], m[2]]
    .map((side) =>
      fold(side)
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 2 && !GENERIC_PARTY_WORDS.has(w) && !STOPWORDS.has(w)),
    )
    .filter((side) => side.length > 0);
}

/**
 * Levenshtein distance, giving up (returning max + 1) once it must exceed `max`.
 * @param {string} a @param {string} b @param {number} max
 */
export function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const v = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** How many typos to forgive in a word of this length (short words must match exactly). */
export const typoBudget = (word) =>
  /\d/.test(word) || word.length < 5 ? 0 : word.length < 9 ? 1 : 2;

/** True when two words are equal or within the typo budget of each other. */
export function fuzzyEqual(a, b) {
  if (a === b) return true;
  const budget = Math.min(typoBudget(a), typoBudget(b));
  return budget > 0 && editDistance(a, b, budget) <= budget;
}

/**
 * @param {{
 *   repos: { study?: any },
 *   embeddings?: ReturnType<typeof import("../integrations/embeddings.js").createEmbeddingsClient> | null,
 *   logger: import("pino").Logger,
 *   options?: Partial<typeof DEFAULT_OPTIONS>,
 *   now?: () => Date
 * }} deps
 */
export function createRetrievalService({
  repos,
  embeddings = null,
  logger,
  options = {},
  now = () => new Date(),
}) {
  const opt = { ...DEFAULT_OPTIONS, ...options };
  const studyRepo = repos?.study;

  /** @type {{ sig: string, sourceIndex: any, topicIndex: any, vectors: Map<string, Float32Array>, loadedAt: number, stale: number } | null} */
  let cache = null;
  /** @type {{ at: number, briefs: Map<string, any> } | null} */
  let briefCache = null;

  async function loadBriefs() {
    if (briefCache && Date.now() - briefCache.at < opt.briefTtlMs) return briefCache.briefs;
    const briefs = new Map();
    if (typeof studyRepo?.listBriefs === "function") {
      try {
        for (const b of await studyRepo.listBriefs()) briefs.set(b.id, b);
      } catch (err) {
        logger.debug({ err }, "Could not load briefs for retrieval index");
      }
    }
    briefCache = { at: Date.now(), briefs };
    return briefs;
  }

  /** @param {any[]} allSources @param {any[]} allTopics */
  function signature(allSources, allTopics) {
    const sig =
      (allSources ?? [])
        .map(
          (s) =>
            `${s.id}:${s.lastCheckedAt ?? ""}:${s.reviewStatus ?? ""}:${s.treatmentStatus ?? ""}:${s.jurisdiction ?? ""}:${String(s.ratio ?? "").length}`,
        )
        .sort()
        .join("|") +
      "#" +
      (allTopics ?? [])
        .map((t) => `${t.id}:${String(t.rule ?? "").length}`)
        .sort()
        .join("|");
    return createHash("sha256").update(sig).digest("hex").slice(0, 20);
  }

  /** @param {IndexedDoc[]} docs */
  function finishIndex(docs) {
    const df = new Map();
    let totalLen = 0;
    for (const d of docs) {
      totalLen += d.len;
      for (const term of d.tf.keys()) df.set(term, (df.get(term) ?? 0) + 1);
    }
    return { docs, df, n: docs.length, avgLen: totalLen / Math.max(1, docs.length) };
  }

  /** @param {"source" | "topic"} kind @param {any} raw @param {any} [brief] */
  function indexDoc(kind, raw, brief) {
    const fields = kind === "source" ? sourceFields(raw, brief) : topicFields(raw);
    const { tf, len } = weightedTermFreqs(fields);
    const titleText =
      kind === "source"
        ? `${raw.id} ${raw.title} ${raw.shortLabel ?? ""} ${raw.citation ?? ""}`
        : `${raw.id} ${raw.title}`;
    const fullText = fields.map((f) => f.text).join(" ");
    return {
      kind,
      id: raw.id,
      unitId: raw.unitId,
      raw,
      tf,
      len,
      titleTokens: new Set(tokenize(titleText)),
      refs: extractStatutoryRefs(
        kind === "source"
          ? `${raw.citation} ${raw.shortLabel} ${raw.paragraphRef} ${raw.section}`
          : "",
      ),
      citations: extractReportCitations(kind === "source" ? `${raw.citation}` : ""),
      text: fullText,
    };
  }

  async function ensureIndex(allSources, allTopics) {
    const sig = signature(allSources, allTopics);
    const fresh = cache && cache.sig === sig && Date.now() - cache.loadedAt < opt.vectorTtlMs;
    if (fresh) return cache;

    const briefs = await loadBriefs();
    const sourceIndex = finishIndex(allSources.map((s) => indexDoc("source", s, briefs.get(s.id))));
    const topicIndex = finishIndex(allTopics.map((t) => indexDoc("topic", t)));

    /** @type {Map<string, Float32Array>} */
    const vectors = new Map();
    let stale = 0;
    if (
      embeddings?.enabled &&
      embeddings.model &&
      typeof studyRepo?.listEmbeddings === "function"
    ) {
      try {
        const stored = await studyRepo.listEmbeddings({ model: embeddings.model });
        const expected = new Map();
        for (const s of allSources) expected.set(`source:${s.id}`, buildEmbeddingText("source", s));
        for (const t of allTopics) expected.set(`topic:${t.id}`, buildEmbeddingText("topic", t));
        for (const [id, b] of briefs) expected.set(`brief:${id}`, buildEmbeddingText("brief", b));
        for (const row of stored) {
          const key = `${row.kind}:${row.id}`;
          const text = expected.get(key);
          if (text === undefined) continue;
          if (
            contentHash(text) !== row.contentHash ||
            row.vector.length !== embeddings.dimensions
          ) {
            stale += 1;
            continue;
          }
          vectors.set(key, row.vector);
        }
      } catch (err) {
        logger.warn({ err }, "Could not load embeddings; using lexical retrieval only");
      }
    }
    cache = { sig, sourceIndex, topicIndex, vectors, loadedAt: Date.now(), stale };
    if (stale > 0) {
      logger.warn({ stale }, "Stored embeddings are out of date; run `npm run db:embed:corpus`");
    }
    return cache;
  }

  /**
   * Build the question's term groups: original terms (weight 1) decide coverage; synonym
   * expansions (lower weight) only add recall to the BM25 score.
   * @param {string} question
   */
  function analyseQuestion(question) {
    const translated = translateSwahili(question);
    const original = [...new Set(tokenize(translated))];
    const lower = ` ${fold(translated)
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")} `;
    const expansions = new Map();
    for (const group of SYNONYM_GROUPS) {
      if (!group.some((g) => lower.includes(` ${g} `))) continue;
      for (const g of group) {
        for (const tok of tokenize(g)) {
          if (!original.includes(tok)) expansions.set(tok, SYNONYM_WEIGHT);
        }
      }
    }
    return {
      original,
      expansions,
      refs: extractStatutoryRefs(question),
      citations: extractReportCitations(question),
    };
  }

  /**
   * Score every document of one index lexically.
   * @param {ReturnType<typeof finishIndex>} index
   * @param {ReturnType<typeof analyseQuestion>} q
   */
  function scoreLexical(index, q) {
    const termIdf = new Map();
    const allTerms = [...q.original, ...q.expansions.keys()];
    for (const t of allTerms) termIdf.set(t, idf(index.n, index.df.get(t) ?? 0));
    // Terms absent from the whole corpus carry the *average* idf of known terms so that a
    // single typo does not dominate, but several unknown words still sink coverage.
    const known = q.original.filter((t) => index.df.has(t)).map((t) => termIdf.get(t));
    const avgKnown = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
    for (const t of q.original) if (!index.df.has(t)) termIdf.set(t, avgKnown);

    const core = [...q.original]
      .sort((a, b) => termIdf.get(b) - termIdf.get(a))
      .slice(0, opt.coreTerms);
    const coreTotal = core.reduce((sum, t) => sum + termIdf.get(t), 0) || 1;

    return index.docs.map((d) => {
      let bm25 = 0;
      const norm = 1 - BM25_B + BM25_B * (d.len / (index.avgLen || 1));
      for (const t of allTerms) {
        const f = d.tf.get(t);
        if (!f) continue;
        const w = q.expansions.get(t) ?? 1;
        bm25 += w * termIdf.get(t) * ((f * (BM25_K1 + 1)) / (f + BM25_K1 * norm));
      }
      let matched = 0;
      let matchedCount = 0;
      for (const t of core) {
        if (!d.tf.has(t)) continue;
        matched += termIdf.get(t);
        matchedCount += 1;
      }
      const coverage = matched / coreTotal;
      const titleHits = core.filter((t) => d.titleTokens.has(t)).length;
      const titleAny = titleHits > 0;
      const rareDf = Math.max(1, Math.round(index.n * 0.02));
      const titleHit = core.some((t) => d.titleTokens.has(t) && (index.df.get(t) ?? 0) <= rareDf);
      // A lone body-text mention is not evidence of relevance: require two core terms, or a
      // title match, or (for one-word questions) a term that is substantive in the text.
      const lexicalOk =
        (matchedCount >= 2 && coverage >= opt.minCoverage) ||
        (titleAny && coverage >= 0.5) ||
        (core.length === 1 && matchedCount === 1 && (d.tf.get(core[0]) ?? 0) >= 2);
      return {
        doc: d,
        bm25,
        coverage,
        titleHit,
        titleHits,
        coreCount: core.length,
        lexicalOk,
        lexScore: bm25 * (0.4 + coverage),
      };
    });
  }

  /**
   * True when the question names a case ("X v Y") that no source title matches, even allowing
   * for typos. Genuine cases with misspelt names still resolve; invented ones do not.
   * @param {string} question
   * @param {IndexedDoc[]} sourceDocs
   */
  function namedCaseUnverifiable(question, sourceDocs) {
    const sides = extractNamedCaseSides(question);
    if (!sides.length) return false;
    return !sourceDocs.some((d) =>
      sides.every((side) =>
        side.some((tok) => {
          const t = stem(tok);
          return d.titleTokens.has(t) || [...d.titleTokens].some((w) => fuzzyEqual(t, w));
        }),
      ),
    );
  }

  /**
   * True when the question names a statute ("the X Act") whose distinctive words the corpus has
   * never seen, even allowing for typos. Real Acts, and misspelt ones, still resolve; invented
   * ones are refused instead of being answered from loosely related material.
   * @param {string} question
   * @param {Array<Map<string, number>>} dfMaps document-frequency maps of the indexes
   */
  function namedActUnverifiable(question, dfMaps) {
    const GENERIC = new Set([
      "law",
      "kenya",
      "kenyan",
      "republic",
      "constitution",
      "section",
      "article",
    ]);
    let unknown = 0;
    let known = 0;
    for (const m of String(question ?? "").matchAll(
      /((?:[A-Z][A-Za-z'-]+[^\S\r\n]+){1,4})Act\b/g,
    )) {
      for (const raw of m[1].trim().split(/\s+/)) {
        const t = stem(raw.toLowerCase());
        if (t.length < 3 || STOPWORDS.has(t) || GENERIC.has(t)) continue;
        // One extra edit is forgiven here so a transposition ("contrcat") is not mistaken for an
        // invented Act; wrongly forgiving only means we fall back to normal retrieval.
        const base = typoBudget(t);
        const budget = base && t.length >= 8 ? base + 1 : base;
        const seen = dfMaps.some(
          (df) =>
            df.has(t) ||
            (budget > 0 && [...df.keys()].some((cand) => editDistance(t, cand, budget) <= budget)),
        );
        if (seen) known += 1;
        else unknown += 1;
      }
    }
    return unknown >= 1 && unknown >= known;
  }

  /**
   * Replace question terms the corpus has never seen by their closest known spelling
   * ("carill" -> "carlill"). Terms with no near neighbour are left alone so that genuinely
   * unknown words still count against relevance.
   * @param {ReturnType<typeof analyseQuestion>} q
   * @param {Array<Map<string, number>>} dfMaps document-frequency maps of the indexes
   */
  function correctTypos(q, dfMaps) {
    const known = (t) => dfMaps.some((m) => m.has(t));
    const corrections = [];
    q.original = q.original.map((term) => {
      const budget = typoBudget(term);
      if (!budget || known(term)) return term;
      let best = null;
      for (const m of dfMaps) {
        for (const [cand, df] of m) {
          const dist = editDistance(term, cand, budget);
          if (dist > budget) continue;
          if (!best || dist < best.dist || (dist === best.dist && df > best.df)) {
            best = { cand, dist, df };
          }
        }
      }
      if (!best) return term;
      corrections.push({ from: term, to: best.cand });
      return best.cand;
    });
    q.original = [...new Set(q.original)];
    return corrections;
  }

  /** @param {string} question */
  function hasFutureCitation(question) {
    const yearNow = now().getFullYear();
    for (const m of question.matchAll(/\[(\d{4})\]/g)) if (Number(m[1]) > yearNow) return true;
    return false;
  }

  const isFollowUp = (question) => tokenize(question).length <= 1;

  /** Reciprocal Rank Fusion over ranked id lists. */
  function fuse(lists) {
    const scores = new Map();
    for (const { ids, weight } of lists) {
      ids.forEach((id, rank) => {
        scores.set(id, (scores.get(id) ?? 0) + weight / (opt.rrfK + rank + 1));
      });
    }
    return scores;
  }

  const empty = (reason, extra = {}) => ({
    topic: null,
    sources: [],
    detectedUnitId: null,
    retrieval: {
      strategy: "hybrid",
      confidence: "none",
      reason,
      semantic: "disabled",
      fulltext: "disabled",
      jurisdictions: [],
      missingJurisdictions: [],
      ambiguous: false,
      ...extra,
    },
  });

  return {
    options: opt,

    /**
     * @param {{
     *   question: string, unitId?: string | null, allSources: any[], allTopics: any[],
     *   lastTopicId?: string | null, mode?: string,
     *   history?: Array<{ role: string, content: string }>
     * }} input
     */
    async retrieve({
      question,
      unitId = null,
      allSources,
      allTopics,
      lastTopicId = null,
      mode,
      history = [],
    }) {
      const text = String(question ?? "");

      // Honest refusals that need no ranking.
      if (hasFutureCitation(text)) return empty("unverifiable_citation");

      // Socratic/Moot follow-ups ("go on", "next") keep the previous topic.
      const continuation = (mode === "socratic" || mode === "moot") && lastTopicId;
      if (!tokenize(text).length && continuation) {
        const prev = allTopics.find((t) => t.id === lastTopicId) ?? null;
        if (prev) {
          const sources = (prev.sourceIds ?? [])
            .map((id) => allSources.find((s) => s.id === id))
            .filter(Boolean)
            .map((s, i) => ({ ...s, index: i + 1 }));
          return {
            ...empty(null),
            topic: prev,
            sources,
            detectedUnitId: prev.unitId ?? null,
            retrieval: { ...empty(null).retrieval, confidence: "medium", strategy: "continuation" },
          };
        }
      }

      // A bare follow-up ("and what about damages?") borrows the previous student turn.
      let effective = text;
      if (isFollowUp(text) && Array.isArray(history)) {
        const prevUser = [...history].reverse().find((m) => m?.role === "user");
        if (prevUser?.content) effective = `${prevUser.content} ${text}`;
      }

      const idx = await ensureIndex(allSources, allTopics);
      if (namedCaseUnverifiable(text, idx.sourceIndex.docs)) return empty("unverifiable_citation");
      if (namedActUnverifiable(text, [idx.sourceIndex.df, idx.topicIndex.df])) {
        return empty("unverifiable_citation");
      }
      const q = analyseQuestion(effective);
      const corrections = correctTypos(q, [idx.sourceIndex.df, idx.topicIndex.df]);
      if (!q.original.length && !q.refs.size && !q.citations.size)
        return empty("no_relevant_sources");

      const hasUnit = Boolean(unitId && unitId !== "all");
      const wantsTreatment = TREATMENT_CUES.test(text);
      const mentioned = detectJurisdictions(effective);
      const foreign = new Set([...mentioned].filter((j) => j !== "KE"));
      const comparative = foreign.size > 0 || COMPARATIVE_CUES.test(text);

      // ---- Signals ---------------------------------------------------------------------
      const srcScores = scoreLexical(idx.sourceIndex, q);
      const topScores = scoreLexical(idx.topicIndex, q);

      let queryVec = null;
      let semanticState = "disabled";
      if (embeddings?.enabled) {
        queryVec = idx.vectors.size ? await embeddings.embedQuery(effective) : null;
        semanticState = queryVec ? "used" : "unavailable";
      }
      const cosineOf = (kind, id) => {
        if (!queryVec) return 0;
        const own = idx.vectors.get(`${kind}:${id}`);
        const brief = kind === "source" ? idx.vectors.get(`brief:${id}`) : null;
        return Math.max(own ? dot(queryVec, own) : 0, brief ? dot(queryVec, brief) : 0);
      };

      let fulltextState = "disabled";
      /** @type {Map<string, number>} */
      const fulltextRank = new Map();
      if (typeof studyRepo?.searchFulltext === "function") {
        try {
          const hits = await studyRepo.searchFulltext({
            query: effective,
            unitId: hasUnit ? unitId : null,
            limit: 30,
          });
          hits.forEach((h, i) => {
            const key = `${h.kind === "brief" ? "source" : h.kind}:${h.id}`;
            if (!fulltextRank.has(key)) fulltextRank.set(key, i);
          });
          fulltextState = "used";
        } catch (err) {
          fulltextState = "unavailable";
          logger.debug({ err }, "FULLTEXT search unavailable");
        }
      }

      const annotate = (rows, kind) =>
        rows.map((r) => {
          const cosine = cosineOf(kind, r.doc.id);
          // "Exact" = the question names this very authority (statutory ref, report citation,
          // or a rare title term). Only sources can be named; topics never get this bonus.
          const exact =
            kind === "source" &&
            ([...q.refs].some((ref) => r.doc.refs.has(ref)) ||
              [...q.citations].some((c) => r.doc.citations.has(c)) ||
              (r.titleHit && r.coverage >= 0.5) ||
              (r.coreCount >= 2 && r.titleHits === r.coreCount));
          const eligible = r.lexicalOk || cosine >= opt.semanticFloor || Boolean(exact);
          const strong =
            r.coverage >= opt.strongCoverage || cosine >= opt.semanticStrong || Boolean(exact);
          return { ...r, kind, cosine, exact: Boolean(exact), eligible, strong };
        });

      const scoreAdjust = (row) => {
        const raw = row.doc.raw;
        let m = 1;
        if (hasUnit && row.doc.unitId === unitId) m *= 1.2;
        if (row.kind === "source") {
          const juris = raw.jurisdiction ?? "KE";
          if (!mentioned.has(juris))
            m *= AUTHORITY_PRIOR[raw.authorityWeight ?? "binding_kenya"] ?? 1;
          if (raw.treatmentStatus === "overruled" && !wantsTreatment) m *= 0.5;
        }
        return m;
      };

      const rank = (rows, kind) => {
        const eligible = rows.filter((r) => r.eligible);
        const lists = [
          {
            ids: [...eligible].sort((a, b) => b.lexScore - a.lexScore).map((r) => r.doc.id),
            weight: 1,
          },
          {
            ids: eligible
              .filter((r) => r.cosine >= opt.semanticFloor)
              .sort((a, b) => b.cosine - a.cosine)
              .slice(0, 25)
              .map((r) => r.doc.id),
            weight: 1,
          },
          {
            ids: eligible
              .filter((r) => r.exact)
              .sort((a, b) => (b.titleHits ?? 0) - (a.titleHits ?? 0) || b.lexScore - a.lexScore)
              .map((r) => r.doc.id),
            weight: 2,
          },
          {
            ids: eligible
              .filter((r) => fulltextRank.has(`${kind}:${r.doc.id}`))
              .sort(
                (a, b) =>
                  fulltextRank.get(`${kind}:${a.doc.id}`) - fulltextRank.get(`${kind}:${b.doc.id}`),
              )
              .map((r) => r.doc.id),
            weight: 0.6,
          },
        ];
        const fused = fuse(lists);
        return eligible
          .map((r) => ({ ...r, fused: (fused.get(r.doc.id) ?? 0) * scoreAdjust(r) }))
          .sort((a, b) => b.fused - a.fused);
      };

      let rankedSources = rank(annotate(srcScores, "source"), "source");
      let rankedTopics = rank(annotate(topScores, "topic"), "topic");

      // Strength of a ranked row as evidence for "this is what the question is about".
      const quality = (r) =>
        r
          ? r.coverage +
            (r.titleHit ? 0.25 : 0) +
            (r.exact ? 0.5 : 0) +
            Math.max(0, r.cosine - opt.semanticFloor)
          : -1;

      // ---- Unit isolation: selected unit first, cross-unit only when it has nothing -----
      // ... or when another unit holds a clearly stronger match (a student in a Constitutional
      // Law chat who asks about the Law of Contract Act should get the Act, not a weak local hit).
      let crossUnit = false;
      if (hasUnit) {
        const inUnitSources = rankedSources.filter((r) => r.doc.unitId === unitId);
        const inUnitTopics = rankedTopics.filter((r) => r.doc.unitId === unitId);
        if (inUnitSources.length || inUnitTopics.length) {
          const inBest = Math.max(quality(inUnitSources[0]), quality(inUnitTopics[0]));
          const inBestRow =
            quality(inUnitSources[0]) >= quality(inUnitTopics[0])
              ? inUnitSources[0]
              : inUnitTopics[0];
          const outSource = rankedSources.find((r) => r.doc.unitId !== unitId);
          // A named case ("Donoghue v Stevenson") whose title matches an out-of-unit source beats an
          // in-unit source that merely mentions it.
          const sides = extractNamedCaseSides(text);
          const titleMatches = (row) =>
            Boolean(row) &&
            sides.length > 0 &&
            sides.every((side) =>
              side.some((tok) => {
                const t = stem(tok);
                return (
                  row.doc.titleTokens.has(t) ||
                  [...row.doc.titleTokens].some((w) => fuzzyEqual(t, w))
                );
              }),
            );
          const outClearlyBetter =
            outSource &&
            !inBestRow?.exact &&
            ((outSource.exact && quality(outSource) >= inBest + UNIT_OVERRIDE_MARGIN) ||
              (titleMatches(outSource) && !titleMatches(inBestRow)));
          if (outClearlyBetter) {
            crossUnit = true;
            // The unit boost put the in-unit rows first; the clearly better match leads instead.
            rankedSources = [outSource, ...rankedSources.filter((r) => r !== outSource)];
          } else {
            rankedSources = inUnitSources;
            rankedTopics = inUnitTopics;
          }
        } else {
          crossUnit = true;
        }
      }

      // When the student's unit did not settle things (no unit, or nothing relevant in it), let
      // the strongest evidence across sources AND topics pick the unit, so a loosely matching
      // topic cannot drag the answer away from a source that matches the question's title terms.
      if (!hasUnit || crossUnit) {
        const lead =
          quality(rankedSources[0]) >= quality(rankedTopics[0])
            ? rankedSources[0]
            : rankedTopics[0];
        const leadUnit = lead?.doc.unitId;
        if (leadUnit) {
          rankedTopics = rankedTopics.filter((r) => r.doc.unitId === leadUnit);
          if (!comparative) rankedSources = rankedSources.filter((r) => r.doc.unitId === leadUnit);
        }
      }

      // If the question names a specific authority, prefer a topic that actually contains it.
      const namedLead =
        rankedSources[0] && (rankedSources[0].exact || rankedSources[0].strong)
          ? rankedSources[0]
          : null;
      const bestTopicRow =
        (namedLead &&
          rankedTopics.find(
            (t) =>
              (t.doc.raw.sourceIds ?? []).includes(namedLead.doc.id) && (t.strong || t.lexicalOk),
          )) ||
        rankedTopics[0] ||
        null;
      const bestTopic =
        bestTopicRow && (bestTopicRow.strong || bestTopicRow.coverage >= opt.minCoverage + 0.1)
          ? bestTopicRow.doc.raw
          : null;

      // ---- Compose the source list -------------------------------------------------------
      const byId = new Map(allSources.map((s) => [s.id, s]));
      let chosen = [];
      let detectedUnit = null;
      if (bestTopic) {
        const topicSources = (bestTopic.sourceIds ?? []).map((id) => byId.get(id)).filter(Boolean);
        // The strongest direct matches lead (even when the topic already lists them), followed by
        // the topic's own reading list, so a question that names an authority always shows it first.
        const direct = rankedSources
          .filter((r) => r.strong)
          .slice(0, 2)
          .map((r) => r.doc.raw);
        detectedUnit = bestTopic.unitId ?? direct[0]?.unitId ?? null;
        const seen = new Set();
        chosen = [...direct, ...topicSources].filter((s) => {
          if (seen.has(s.id) || (detectedUnit && s.unitId !== detectedUnit)) return false;
          seen.add(s.id);
          return true;
        });
      }

      let missingJurisdictions = [];
      if (!chosen.length) {
        const top = rankedSources[0];
        detectedUnit = top?.doc.unitId ?? null;
        const pool =
          detectedUnit && !comparative
            ? rankedSources.filter((r) => r.doc.unitId === detectedUnit)
            : rankedSources;
        const topIsExactAuthority = Boolean(
          top && !comparative && (top.exact || (top.titleHit && top.coverage >= 0.8)),
        );
        const pruned = topIsExactAuthority
          ? pool.filter((r, idx) => idx === 0 || r.exact || (r.titleHit && r.coverage >= 0.6))
          : pool;
        chosen = pruned
          .slice(0, comparative ? opt.maxComparativeSources : opt.maxSources)
          .map((r) => r.doc.raw);
      }

      // ---- Jurisdiction balancing for comparative questions -------------------------------
      if (comparative) {
        const wanted = [...new Set(["KE", ...foreign])];
        const picked = new Map(chosen.map((s) => [s.id, s]));
        for (const j of wanted) {
          const have = [...picked.values()].filter((s) => (s.jurisdiction ?? "KE") === j).length;
          const candidates = rankedSources
            .filter((r) => (r.doc.raw.jurisdiction ?? "KE") === j && !picked.has(r.doc.id))
            .slice(0, Math.max(0, opt.perJurisdiction - have));
          for (const c of candidates) picked.set(c.doc.id, c.doc.raw);
          const total = [...picked.values()].filter((s) => (s.jurisdiction ?? "KE") === j).length;
          if (total === 0 && j !== "KE") missingJurisdictions.push(j);
        }
        const order = new Map(rankedSources.map((r, i) => [r.doc.id, i]));
        chosen = [...picked.values()]
          .sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999))
          .slice(0, opt.maxComparativeSources);
        if (!detectedUnit) detectedUnit = chosen[0]?.unitId ?? null;
      }

      if (!chosen.length) {
        return empty("no_relevant_sources", {
          semantic: semanticState,
          fulltext: fulltextState,
          jurisdictions: [...mentioned],
          missingJurisdictions,
        });
      }

      // ---- Ambiguity: near-tied candidates from different units when no unit was chosen ----
      let ambiguous = false;
      if (!hasUnit && rankedSources.length > 1) {
        const a = rankedSources[0];
        const b = rankedSources.find((r) => r.doc.unitId !== a.doc.unitId);
        ambiguous = Boolean(b && b.fused >= a.fused * 0.9);
      }

      const lead = rankedSources[0];
      const candidates = [...rankedSources.slice(0, 8), ...rankedTopics.slice(0, 3)].map((r) => ({
        kind: r.kind,
        id: r.doc.id,
        unitId: r.doc.unitId,
        fused: Number(r.fused.toFixed(5)),
        coverage: Number(r.coverage.toFixed(2)),
        cosine: Number(r.cosine.toFixed(3)),
        exact: r.exact,
      }));
      const confidence = lead?.exact || lead?.strong ? "high" : bestTopic ? "medium" : "low";

      return {
        topic: bestTopic,
        detectedUnitId: detectedUnit,
        sources: chosen.map((s, i) => ({ ...s, index: i + 1 })),
        retrieval: {
          strategy: semanticState === "used" ? "hybrid" : "lexical",
          confidence,
          reason: null,
          semantic: semanticState,
          fulltext: fulltextState,
          jurisdictions: [...mentioned],
          missingJurisdictions,
          ambiguous,
          crossUnit,
          staleVectors: idx.stale,
          candidates,
          corrections,
        },
      };
    },
  };
}
