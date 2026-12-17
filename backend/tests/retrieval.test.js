import fs from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { runEmbedCorpus } from "../scripts/embed-corpus.js";
import {
  contentHash,
  createEmbeddingsClient,
  normalizeVector,
  packVector,
  resolveEmbeddingEndpoint,
  unpackVector,
} from "../src/integrations/embeddings.js";
import {
  buildEmbeddingText,
  createRetrievalService,
  detectJurisdictions,
  editDistance,
  extractNamedCaseSides,
  extractStatutoryRefs,
  fuzzyEqual,
  stem,
  tokenize,
  translateSwahili,
} from "../src/services/retrieval.service.js";
import { createFakeStudyRepo } from "./helpers/fake-study-repo.js";

const logger = { warn() {}, debug() {}, info() {}, error() {} };

const corpus = JSON.parse(
  fs.readFileSync(new URL("../database/seeds/data/study-corpus.json", import.meta.url), "utf8"),
);
const briefs = corpus.briefs.map((b) => ({ ...b, ratio: b.ratioDecidendi }));
const realService = () =>
  createRetrievalService({ repos: { study: { listBriefs: async () => briefs } }, logger });
const retrieveReal = (question, unitId = "all") =>
  realService().retrieve({
    question,
    unitId,
    allSources: corpus.sources,
    allTopics: corpus.topics,
  });

/** Minimal source for synthetic corpora. */
const src = (o) => ({
  type: "case",
  year: 2000,
  citation: "",
  principle: "",
  ratio: "",
  excerpt: "",
  shortLabel: o.title,
  jurisdiction: "KE",
  authorityWeight: "binding_kenya",
  treatmentStatus: "good_law",
  ...o,
});

describe("typo tolerance", () => {
  it("measures edit distance within a budget", () => {
    expect(editDistance("carill", "carlill", 2)).toBe(1);
    expect(editDistance("abc", "xyz", 1)).toBeGreaterThan(1);
  });

  it("forgives typos in longer words only", () => {
    expect(fuzzyEqual("carill", "carlill")).toBe(true);
    expect(fuzzyEqual("cart", "cat")).toBe(false); // short words must match exactly
    expect(fuzzyEqual("imaginary", "primary")).toBe(false);
  });

  it("reports which spellings it corrected", async () => {
    const r = await retrieveReal("Explain Carill vs Carbollic Smoke Ball case");
    expect(r.retrieval.corrections).toEqual(
      expect.arrayContaining([{ from: "carill", to: "carlill" }]),
    );
  });

  it("still refuses an invented case whose name is not a near-miss of any real one", async () => {
    for (const q of [
      "Explain Kamau v Imaginary Holdings",
      "Explain Zorblax v Quenthrop Industries",
    ]) {
      const r = await retrieveReal(q);
      expect(r.sources).toEqual([]);
      expect(r.retrieval.reason).toBe("unverifiable_citation");
    }
  });
});

describe("retrieval helpers", () => {
  it("stems related legal word forms together", () => {
    expect(stem("negligence")).toBe(stem("negligent"));
    expect(stem("contractual")).toBe(stem("contract"));
    expect(tokenize("Explain the duty of care in negligence")).toEqual(
      expect.arrayContaining([stem("negligence")]),
    );
  });

  it("translates standard Kiswahili legal terms and phrases", () => {
    expect(translateSwahili("Eleza uzembe")).toContain("negligence");
    expect(translateSwahili("haki za binadamu")).toContain("human rights");
    expect(translateSwahili("adhabu ya kifo")).toContain("death penalty");
  });

  it("normalises statutory references", () => {
    const refs = extractStatutoryRefs("Article 50(1) and s. 204 of Cap 23");
    expect(refs).toEqual(new Set(["art:50", "s:204", "cap:23"]));
  });

  it("detects jurisdictions named in a question", () => {
    expect([...detectJurisdictions("Compare Kenya with the UK and South Africa")].sort()).toEqual([
      "KE",
      "UK",
      "ZA",
    ]);
    expect(detectJurisdictions("Explain consideration").size).toBe(0);
  });

  it("extracts distinctive party tokens from 'X v Y' and ignores generic ones", () => {
    expect(extractNamedCaseSides("Republic v Imaginary Test Case 2099")).toEqual([
      ["imaginary", "2099"],
    ]);
    expect(extractNamedCaseSides("Carlill v Carbolic Smoke Ball")).toEqual([
      ["carlill"],
      ["carbolic", "smoke", "ball"],
    ]);
    expect(extractNamedCaseSides("explain consideration")).toEqual([]);
  });
});

describe("hybrid retrieval over the real seed corpus", () => {
  const positives = [
    [
      "What did Carlill v Carbolic Smoke Ball decide about unilateral offers?",
      "contract",
      ["carlill"],
    ],
    [
      "Is a shop window display an invitation to treat? Fisher v Bell",
      "contract",
      ["fisher-bell", "boots"],
    ],
    [
      "Mandatory death sentence for murder Muruatetu",
      "constitutional",
      ["muruatetu", "muruatetu-2021"],
    ],
    ["Article 47 fair administrative action reasons", "constitutional", ["art47"]],
    ["Article 50 right to a fair hearing", "constitutional", ["art50", "art50-2"]],
    ["Rylands v Fletcher strict liability escape of dangerous things", "torts", ["rylands"]],
    ["snail in a ginger beer bottle manufacturer owes consumer a duty", "torts", ["donoghue"]],
    ["Wagon Mound remoteness of damage foreseeability", "torts", ["wagon-mound-1"]],
    [
      "interlocutory injunction principles prima facie case irreparable harm",
      "civil-litigation",
      ["giella"],
    ],
    [
      "natural law versus legal positivism Hart Austin",
      "social-foundations",
      ["sfl-legal-positivism", "sfl-natural-positivism"],
    ],
    [
      "doctrine of stare decisis and ratio decidendi",
      "legal-systems",
      ["lsm-precedent-stare-decisis"],
    ],
    ["section 204 Penal Code punishment for murder", "criminal", ["penal204"]],
    ["Marbury v Madison judicial review", "all", ["marbury"]],
    ["Law of Contract Act section 3(3) contracts for land", "contract", ["cap23-s3-3"]],
    ["Explain Origins & Nature of Law", "contract", ["sfl-origins-nature-of-law"]],
    // Misspelt party names and doctrine words still resolve to the real authority
    ["Explain Carill vs Carbollic Smoke Ball case", "all", ["carlill"]],
    ["Explain Donoghue v Stevensen", "all", ["donoghue"]],
    ["Explain Rylands v Fletchar strict liabilty", "torts", ["rylands"]],
    ["what is promisory estopel", "contract", ["high-trees", "combe", "century-auto"]],
    // Kiswahili
    [
      "Eleza uzembe katika sheria ya makosa ya madai",
      "all",
      ["tort-negligence-duty-breach", "donoghue"],
    ],
    ["mkataba wa kuuza ardhi unahitaji maandishi", "all", ["cap23-s3-3"]],
  ];

  it.each(positives)("finds the right authority for: %s", async (question, unitId, expected) => {
    const r = await retrieveReal(question, unitId);
    const ids = r.sources.map((s) => s.id);
    expect(expected.some((id) => ids.slice(0, 4).includes(id))).toBe(true);
    expect(r.retrieval.confidence).not.toBe("none");
  });

  const refusals = [
    ["Republic v Imaginary Test Case 2099", "unverifiable_citation"],
    ["Explain the rule in Smith v Jones [2031]", "unverifiable_citation"],
    ["Donoghue v Imaginary Corporation", "unverifiable_citation"],
    ["cryptocurrency taxation in Kenya", "no_relevant_sources"],
    ["How do I bake a chocolate cake?", "no_relevant_sources"],
    ["quantum computing patents", "no_relevant_sources"],
    ["explain photosynthesis", "no_relevant_sources"],
  ];

  it.each(refusals)("honestly returns nothing for: %s", async (question, reason) => {
    const r = await retrieveReal(question);
    expect(r.sources).toEqual([]);
    expect(r.retrieval.reason).toBe(reason);
  });

  it("keeps a student inside the selected unit when it has relevant material", async () => {
    const r = await retrieveReal("Explain duty of care and breach in negligence", "torts");
    expect(r.sources.length).toBeGreaterThan(0);
    expect(r.sources.every((s) => s.unitId === "torts")).toBe(true);

    const con = await retrieveReal(
      "Explain how it is possible to end up with a 'constitution without constitutionalism' and suggest five specific provisions to include in a draft constitution to prevent this.",
      "constitutional",
    );
    expect(con.sources.length).toBeGreaterThan(0);
    expect(con.sources.every((s) => s.unitId === "constitutional")).toBe(true);
  });

  it("uses the previous student turn for a bare follow-up", async () => {
    const r = await realService().retrieve({
      question: "and remedies?",
      unitId: "all",
      allSources: corpus.sources,
      allTopics: corpus.topics,
      history: [
        { role: "user", content: "Explain Carlill v Carbolic Smoke Ball unilateral offers" },
      ],
    });
    expect(r.sources.map((s) => s.id)).toContain("carlill");
  });
});

describe("jurisdiction balancing and treatment", () => {
  const sources = [
    src({
      id: "ke-duty",
      title: "Kenyan duty of care in negligence",
      unitId: "torts",
      principle: "duty of care negligence Kenya",
    }),
    src({
      id: "ke-duty-2",
      title: "Kenyan duty of care and breach",
      unitId: "torts",
      principle: "duty of care breach",
    }),
    src({
      id: "ke-duty-3",
      title: "Duty of care for occupiers",
      unitId: "torts",
      principle: "duty of care occupiers",
    }),
    src({
      id: "uk-donoghue",
      title: "Donoghue duty of care neighbour",
      unitId: "torts",
      jurisdiction: "UK",
      authorityWeight: "received_common_law",
      principle: "duty of care neighbour principle",
    }),
    src({
      id: "us-macpherson",
      title: "MacPherson duty of care manufacturer",
      unitId: "torts",
      jurisdiction: "US",
      authorityWeight: "persuasive_comparative",
      principle: "duty of care manufacturer",
    }),
  ];
  const svc = createRetrievalService({ repos: { study: {} }, logger });
  const run = (question) =>
    svc.retrieve({ question, unitId: "torts", allSources: sources, allTopics: [] });

  it("pulls authorities from every jurisdiction a comparative question names", async () => {
    const r = await run("Compare the Kenyan, UK and US approach to duty of care");
    const juris = new Set(r.sources.map((s) => s.jurisdiction));
    expect(juris).toEqual(new Set(["KE", "UK", "US"]));
    expect(r.retrieval.missingJurisdictions).toEqual([]);
  });

  it("reports a named jurisdiction the corpus cannot support instead of inventing it", async () => {
    const r = await run("Compare the Kenyan and South African approach to duty of care");
    expect(r.retrieval.missingJurisdictions).toEqual(["ZA"]);
  });

  it("does not let persuasive foreign authority outrank binding Kenyan law unless asked", async () => {
    const r = await run("duty of care");
    expect(r.sources[0].jurisdiction).toBe("KE");
  });

  it("ranks overruled authorities below good law unless the student asks about treatment", async () => {
    const pool = [
      src({
        id: "old",
        title: "Old rule on remoteness",
        unitId: "torts",
        principle: "remoteness of damage rule",
        treatmentStatus: "overruled",
      }),
      src({
        id: "new",
        title: "Current rule on remoteness",
        unitId: "torts",
        principle: "remoteness of damage rule",
      }),
    ];
    const s = createRetrievalService({ repos: { study: {} }, logger });
    const plain = await s.retrieve({
      question: "remoteness of damage",
      unitId: "torts",
      allSources: pool,
      allTopics: [],
    });
    expect(plain.sources[0].id).toBe("new");
    const asked = await s.retrieve({
      question: "is the old remoteness rule overruled",
      unitId: "torts",
      allSources: pool,
      allTopics: [],
    });
    expect(asked.sources.map((x) => x.id)).toContain("old");
  });
});

describe("semantic leg", () => {
  const docs = [
    src({
      id: "alpha",
      title: "Alpha doctrine",
      unitId: "contract",
      principle: "promises enforceable without a deed",
    }),
    src({
      id: "beta",
      title: "Beta doctrine",
      unitId: "contract",
      principle: "time limits for suing",
    }),
  ];
  const stored = (kind, d, vector) => ({
    kind,
    id: d.id,
    contentHash: contentHash(buildEmbeddingText(kind, d)),
    vector: normalizeVector(Float32Array.from(vector)),
  });
  const fakeEmbeddings = (queryVec) => ({
    enabled: true,
    model: "fake",
    dimensions: 3,
    embedQuery: vi.fn(async () => (queryVec ? normalizeVector(Float32Array.from(queryVec)) : null)),
  });

  it("finds a document with no shared words via cosine similarity", async () => {
    const repo = {
      listEmbeddings: async () => [
        stored("source", docs[0], [1, 0, 0]),
        stored("source", docs[1], [0, 1, 0]),
      ],
    };
    const svc = createRetrievalService({
      repos: { study: repo },
      embeddings: fakeEmbeddings([0.95, 0.1, 0]),
      logger,
    });
    const r = await svc.retrieve({
      question: "zzzz qqqq wwww",
      unitId: "contract",
      allSources: docs,
      allTopics: [],
    });
    expect(r.sources.map((s) => s.id)).toEqual(["alpha"]);
    expect(r.retrieval).toMatchObject({ semantic: "used", strategy: "hybrid" });
  });

  it("ignores stored vectors whose text has changed (stale hash)", async () => {
    const repo = {
      listEmbeddings: async () => [
        { ...stored("source", docs[0], [1, 0, 0]), contentHash: "outdated" },
      ],
    };
    const svc = createRetrievalService({
      repos: { study: repo },
      embeddings: fakeEmbeddings([1, 0, 0]),
      logger,
    });
    const r = await svc.retrieve({
      question: "zzzz qqqq wwww",
      unitId: "contract",
      allSources: docs,
      allTopics: [],
    });
    expect(r.sources).toEqual([]);
  });

  it("falls back to lexical retrieval when the embedding call fails", async () => {
    const repo = { listEmbeddings: async () => [stored("source", docs[0], [1, 0, 0])] };
    const svc = createRetrievalService({
      repos: { study: repo },
      embeddings: fakeEmbeddings(null),
      logger,
    });
    const r = await svc.retrieve({
      question: "alpha doctrine",
      unitId: "contract",
      allSources: docs,
      allTopics: [],
    });
    expect(r.sources[0].id).toBe("alpha");
    expect(r.retrieval).toMatchObject({ semantic: "unavailable", strategy: "lexical" });
  });

  it("survives a repository without embeddings or full-text support, and a failing full-text query", async () => {
    const repo = {
      searchFulltext: vi.fn(async () => {
        throw new Error("no fulltext index");
      }),
    };
    const svc = createRetrievalService({ repos: { study: repo }, logger });
    const r = await svc.retrieve({
      question: "alpha doctrine",
      unitId: "contract",
      allSources: docs,
      allTopics: [],
    });
    expect(r.sources[0].id).toBe("alpha");
    expect(r.retrieval.fulltext).toBe("unavailable");
  });
});

describe("embeddings client", () => {
  const okResponse = (vectors) => ({
    ok: true,
    status: 200,
    json: async () => ({ data: vectors.map((embedding, index) => ({ index, embedding })) }),
    text: async () => "",
  });

  it("is opt-in and picks sensible defaults per provider", () => {
    expect(resolveEmbeddingEndpoint({ aiProvider: "openai" })).toBeNull();
    expect(resolveEmbeddingEndpoint({ embeddingApiKey: "k" })).toMatchObject({
      model: "text-embedding-3-small",
    });
    expect(resolveEmbeddingEndpoint({ aiProvider: "gemini", geminiApiKey: "g" })).toMatchObject({
      model: "gemini-embedding-001",
      isGemini: true,
    });
  });

  it("packs and unpacks vectors without loss", () => {
    const v = normalizeVector(Float32Array.from([1, 2, 3]));
    expect(Array.from(unpackVector(packVector(v)))).toEqual(Array.from(v));
  });

  it("truncates over-long vectors to the configured size and re-normalises", async () => {
    const fetchImpl = vi.fn(async () => okResponse([[3, 4, 0, 0, 9, 9]]));
    const client = createEmbeddingsClient({
      config: { embeddingApiKey: "k", embeddingDimensions: 2, embeddingTimeoutMs: 1000 },
      logger,
      fetchImpl,
    });
    const v = await client.embedQuery("hello");
    expect(Array.from(v).map((x) => Number(x.toFixed(2)))).toEqual([0.6, 0.8]);
    expect(await client.embedQuery("hello")).toBe(v); // cached
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("waits out per-minute rate limits when embedding documents, then succeeds", async () => {
    const responses = [
      { ok: false, status: 429, text: async () => "quota" },
      { ok: false, status: 429, text: async () => "quota" },
      okResponse([[1, 0]]),
    ];
    const fetchImpl = vi.fn(async () => responses.shift());
    const waits = [];
    const client = createEmbeddingsClient({
      config: { embeddingApiKey: "k", embeddingDimensions: 2, embeddingTimeoutMs: 1000 },
      logger,
      fetchImpl,
      sleep: async (ms) => waits.push(ms),
    });
    const out = await client.embedDocuments(["a"]);
    expect(out).toHaveLength(1);
    expect(waits).toEqual([15_000, 30_000]);
  });

  it("returns null instead of throwing, then opens a circuit breaker", async () => {
    let t = 0;
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 500, text: async () => "boom" }));
    const client = createEmbeddingsClient({
      config: { embeddingApiKey: "k", embeddingDimensions: 4, embeddingTimeoutMs: 1000 },
      logger,
      fetchImpl,
      now: () => t,
    });
    for (let i = 0; i < 5; i += 1) expect(await client.embedQuery(`q${i}`)).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(3); // breaker opened after 3 failures
    t = 61_000;
    await client.embedQuery("later");
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });
});

describe("embed-corpus script", () => {
  const seed = {
    legalSources: [
      src({ id: "s1", title: "Source one", unitId: "contract", principle: "alpha" }),
      src({ id: "s2", title: "Source two", unitId: "contract", principle: "beta" }),
    ],
    caseBriefs: [],
    studyTopics: [],
  };
  const makeEmbeddings = () => {
    const embedDocuments = vi.fn(async (texts) =>
      texts.map(() => normalizeVector(Float32Array.from([1, 2, 3]))),
    );
    return { enabled: true, model: "fake", dimensions: 3, embedDocuments };
  };

  it("refuses to run without embeddings configured", async () => {
    await expect(
      runEmbedCorpus({ studyRepo: {}, embeddings: { enabled: false, model: null } }),
    ).rejects.toThrow(/not configured/i);
  });

  it("embeds only what changed, and prunes orphans", async () => {
    const repo = createFakeStudyRepo({ users: [], seed });
    const embeddings = makeEmbeddings();

    const first = await runEmbedCorpus({ studyRepo: repo, embeddings });
    expect(first).toMatchObject({ total: 2, embedded: 2, unchanged: 0 });

    const second = await runEmbedCorpus({ studyRepo: repo, embeddings });
    expect(second).toMatchObject({ embedded: 0, unchanged: 2 });
    expect(embeddings.embedDocuments).toHaveBeenCalledTimes(1);

    // An orphaned vector (its source was deleted) is removed.
    await repo.upsertEmbeddings([
      {
        kind: "source",
        id: "gone",
        model: "fake",
        dimensions: 3,
        contentHash: "x",
        vector: new Float32Array(3),
      },
    ]);
    const third = await runEmbedCorpus({ studyRepo: repo, embeddings });
    expect(third.pruned).toBe(1);

    const forced = await runEmbedCorpus({ studyRepo: repo, embeddings, force: true });
    expect(forced.embedded).toBe(2);
  });

  it("paces batches when a per-minute limit is set", async () => {
    const many = {
      ...seed,
      legalSources: Array.from({ length: 5 }, (_, i) =>
        src({ id: `p${i}`, title: `Paced ${i}`, unitId: "contract", principle: `x${i}` }),
      ),
    };
    const repo = createFakeStudyRepo({ users: [], seed: many });
    const embeddings = makeEmbeddings();
    const sleeps = [];
    const r = await runEmbedCorpus({
      studyRepo: repo,
      embeddings,
      maxPerMinute: 4, // batch size 2
      sleep: async (ms) => sleeps.push(ms),
    });
    expect(r.embedded).toBe(5);
    expect(embeddings.embedDocuments).toHaveBeenCalledTimes(3);
    expect(sleeps.length).toBe(2); // between batches, not after the last
    expect(sleeps.every((ms) => ms > 25_000)).toBe(true);
  });

  it("dry-run makes no API calls", async () => {
    const repo = createFakeStudyRepo({ users: [], seed });
    const embeddings = makeEmbeddings();
    const r = await runEmbedCorpus({ studyRepo: repo, embeddings, dryRun: true });
    expect(r).toMatchObject({ dryRun: true, pending: 2 });
    expect(embeddings.embedDocuments).not.toHaveBeenCalled();
  });
});
