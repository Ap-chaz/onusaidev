import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { findRegressions, runEval, swahiliDensity } from "../eval/run.js";
import { verifyAllCitationsAgainstSources } from "../src/integrations/problem-pipeline.js";
import { createAiProvider } from "../src/integrations/ai-provider.js";

const thresholds = JSON.parse(
  fs.readFileSync(new URL("../eval/thresholds.json", import.meta.url), "utf8"),
);

describe("offline evaluation suite", () => {
  it("meets the per-category minimums", async () => {
    const report = await runEval();
    const regressions = findRegressions(report, thresholds);
    const failing = report.results
      .filter((r) => !r.passed)
      .map(
        (r) =>
          `${r.id}: ${r.checks
            .filter((c) => !c.passed)
            .map((c) => c.name)
            .join(", ")}`,
      );
    expect(regressions, `failing cases:\n${failing.join("\n")}`).toEqual([]);
  }, 60_000);

  it("dataset ids are unique and every case has an expectation", () => {
    const { cases } = JSON.parse(
      fs.readFileSync(new URL("../eval/dataset.json", import.meta.url), "utf8"),
    );
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    for (const c of cases) expect(c.expectNone === true || Array.isArray(c.expectAnyOf)).toBe(true);
  });
});

describe("eval helpers", () => {
  it("tells Kiswahili from English", () => {
    expect(swahiliDensity("Mahakama ilisema kuwa ofa ni ya kisheria na ya lazima")).toBeGreaterThan(
      0.3,
    );
    expect(
      swahiliDensity("The court held that the advertisement was a binding offer"),
    ).toBeLessThan(0.1);
  });
});

describe("citation verifier", () => {
  const source = {
    id: "x",
    title: "Dulieu v White",
    citation: "[1901] 2 KB 669",
    ratio: "Nervous shock.",
  };
  it("does not glue a case name to the capitalised word of the next sentence", () => {
    const r = verifyAllCitationsAgainstSources("See Dulieu v White.\nThe court agreed.", [source]);
    expect(r.passed).toBe(true);
  });
  it("still flags a case that is not among the sources", () => {
    const r = verifyAllCitationsAgainstSources("See Zorblax v Quantum.", [source]);
    expect(r.passed).toBe(false);
  });
  it("accepts case names that appear in an authority's treatment note", () => {
    const r = verifyAllCitationsAgainstSources("Overruled in Asma Jilani v Punjab.", [
      { ...source, treatmentNote: "Overruled in Asma Jilani v Punjab (1972)." },
    ]);
    expect(r.passed).toBe(true);
  });
});

describe("grounded fallback", () => {
  const provider = createAiProvider({ config: { aiProvider: "grounded" }, logger: console });
  const base = {
    question: "q",
    unitId: "all",
    mode: "explain_simply",
    language: "en",
    conversationHistory: [],
  };
  const mk = (treatmentStatus) => ({
    id: "a",
    index: 1,
    title: "R v Amkeyo",
    shortLabel: "Amkeyo",
    citation: "(1917) 7 EALR 14",
    type: "case",
    ratio: "A wife is not a competent witness.",
    treatmentStatus,
  });
  it("warns when a source is overruled or distinguished", async () => {
    const over = await provider.generateTutorAnswer({ ...base, sources: [mk("overruled")] });
    expect(over.contentMarkdown).toMatch(/overruled/i);
    const narrowed = await provider.generateTutorAnswer({
      ...base,
      sources: [mk("distinguished")],
    });
    expect(narrowed.contentMarkdown).toMatch(/distinguished/i);
  });
  it("adds no status section for good law", async () => {
    const good = await provider.generateTutorAnswer({ ...base, sources: [mk("good_law")] });
    expect(good.contentMarkdown).not.toMatch(/Authority status/);
  });
  it("warns in Kiswahili too", async () => {
    const sw = await provider.generateTutorAnswer({
      ...base,
      language: "sw",
      sources: [mk("overruled")],
    });
    expect(sw.contentMarkdown).toMatch(/batilishwa/);
  });
});
