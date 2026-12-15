import { describe, expect, it } from "vitest";

import { formatCorpusHealth, runCorpusHealth } from "../scripts/corpus-health.js";
import { createFakeStudyRepo } from "./helpers/fake-study-repo.js";

const MODEL = "gemini-embedding-001";

function source(overrides = {}) {
  return {
    id: "carlill",
    title: "Carlill v Carbolic Smoke Ball Co",
    shortLabel: "Carlill",
    unitId: "contract",
    type: "case",
    citation: "[1893] 1 QB 256",
    excerpt: "A unilateral offer can be accepted by performance.",
    ratio: "Performance of conditions accepts a unilateral offer.",
    sourceUrl: "https://www.bailii.org/",
    verified: true,
    treatmentStatus: "good_law",
    lastCheckedAt: "2026-12-01",
    ...overrides,
  };
}

function makeRepo(seed = {}) {
  return createFakeStudyRepo({
    users: [],
    seed: {
      legalSources: [source()],
      caseBriefs: [
        {
          id: "carlill",
          caseName: "Carlill",
          citation: "[1893] 1 QB 256",
          court: "CA",
          year: 1893,
          unitId: "contract",
          facts: "",
          proceduralHistory: "",
          issues: [],
          holding: "",
          ratioDecidendi: "",
          statutesAndCasesCited: [],
          sourceUrl: "",
          treatmentStatus: "good_law",
          lastCheckedAt: "2026-12-01",
        },
      ],
      studyTopics: [{ id: "t1", unitId: "contract", title: "Consideration" }],
      quizQuestions: [
        {
          id: "q1",
          unitId: "contract",
          topic: "Consideration",
          type: "mcq",
          sourceId: "carlill",
          prompt: "Which case?",
          key: { correct: "a", explanation: "", expected: "" },
        },
      ],
      ...seed,
    },
  });
}

describe("corpus health job", () => {
  it("passes a clean corpus with all embeddings", async () => {
    const repo = makeRepo();
    await repo.upsertEmbeddings(
      ["source:carlill", "brief:carlill", "topic:t1"].map((key) => {
        const [kind, id] = key.split(":");
        return { kind, id, model: MODEL, contentHash: "hash", vector: new Float32Array(2) };
      }),
    );
    const report = await runCorpusHealth({ studyRepo: repo, model: MODEL, today: "2026-12-15" });
    expect(report.blocking).toEqual([]);
    expect(report.duplicateCitations).toEqual([]);
    expect(report.missingEmbeddings).toEqual([]);
    expect(report.staleSources).toEqual([]);
    expect(formatCorpusHealth(report)).toContain("OK: no blocking problems");
  });

  it("reports blocking and non-blocking problems without writing", async () => {
    const repo = makeRepo({
      legalSources: [
        source({ id: "carlill", citation: "[1893] 1 QB 256" }),
        source({ id: "dup", citation: "[1893] 1 QB 256", unitId: "" }),
        source({ id: "empty", citation: "[1900] 1 AC 1", excerpt: " ", ratio: "" }),
        source({ id: "old", citation: "[1800] 1 AC 1", lastCheckedAt: "2025-01-01" }),
      ],
      caseBriefs: [
        {
          id: "carlill",
          caseName: "Carlill",
          citation: "[1893] 1 QB 256",
          court: "CA",
          year: 1893,
          unitId: "contract",
          facts: "",
          proceduralHistory: "",
          issues: [],
          holding: "",
          ratioDecidendi: "",
          statutesAndCasesCited: [],
          sourceUrl: "",
          treatmentStatus: "good_law",
          lastCheckedAt: "2026-12-01",
        },
      ],
      studyTopics: [],
      quizQuestions: [
        {
          id: "q-missing",
          unitId: "contract",
          topic: "Consideration",
          type: "mcq",
          sourceId: "does-not-exist",
          prompt: "Which case?",
          key: { correct: "a", explanation: "", expected: "" },
        },
      ],
    });
    repo.graphEdges = undefined;
    await repo.upsertEmbeddings([
      { kind: "source", id: "carlill", model: MODEL, contentHash: "hash", vector: new Float32Array(2) },
    ]);

    const report = await runCorpusHealth({ studyRepo: repo, model: MODEL, today: "2026-12-15" });
    expect(report.emptyText).toEqual(["empty"]);
    expect(report.duplicateCitations).toEqual([{ citation: "[1893] 1 QB 256", ids: ["carlill", "dup"] }]);
    expect(report.noUnit).toEqual(["dup"]);
    expect(report.briefsWithMissingSource).toEqual([]);
    expect(report.quizzesMissingSource).toEqual(["q-missing"]);
    expect(report.staleSources).toEqual(["old"]);
    expect(report.missingEmbeddings).toEqual(["source:dup", "source:empty", "source:old", "brief:carlill"]);
    expect(report.blocking).toHaveLength(2);
    expect(report.blocking[0]).toContain("empty");
    expect(report.blocking[1]).toContain("q-missing");
    const text = formatCorpusHealth(report);
    expect(text).toContain("BLOCKING: 2 problem(s)");
    // Read-only: the fake sources are unchanged.
    expect((await repo.listSources()).length).toBe(4);
  });
});
