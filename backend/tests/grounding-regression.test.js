import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { verifyAllCitationsAgainstSources } from "../src/integrations/problem-pipeline.js";
import { ensureEntityCoverage, extractQueryEntities } from "../src/services/coverage-gate.service.js";
import { createGroundingService } from "../src/services/grounding.service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const corpus = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../database/seeds/data/study-corpus.json"), "utf8"),
);

describe("Constitution Ch 8-10 corpus & grounding regression", () => {
  it("extracts Chapter 8, 9, and 10 entities and ensures full coverage from study-corpus.json", () => {
    const q = "tell me about chapter 8 9 and 10 of the Constitution of Kenya";
    const entities = extractQueryEntities(q);
    expect(entities.chapters).toEqual([8, 9, 10]);

    const cov = ensureEntityCoverage({
      question: q,
      sources: [],
      allSources: corpus.sources,
      maxTotal: 24,
    });
    expect(cov.missing).toEqual([]);
    expect(cov.covered).toEqual(["Chapter 8", "Chapter 9", "Chapter 10"]);

    const ids = new Set(cov.sources.map((s) => s.id));
    for (const reqId of [
      "cok-ch8",
      "cok-ch9",
      "cok-ch10",
      "cok-art95",
      "cok-art96",
      "cok-art118",
      "cok-art124",
      "cok-art152",
      "cok-art156",
      "cok-art157",
      "cok-art159",
      "cok-art162",
      "cok-art169",
      "cok-art171",
      "cok-art173",
    ]) {
      expect(ids.has(reqId)).toBe(true);
    }

    const art152 = cov.sources.find((s) => s.id === "cok-art152");
    expect(art152.excerpt).toMatch(/fourteen/i);
    expect(art152.excerpt).toMatch(/twenty-two/i);

    const art159 = cov.sources.find((s) => s.id === "cok-art159");
    expect(art159.excerpt).toMatch(/\(\s*e\s*\)/);
  });

  it("flags constitutional trap statements and unsupported citations", async () => {
    const grounding = createGroundingService();
    const cov = ensureEntityCoverage({
      question: "tell me about chapter 8 9 and 10 of the Constitution of Kenya",
      sources: [],
      allSources: corpus.sources,
      maxTotal: 10,
    });

    const badDraft =
      "Parliament is the supreme legislative organ of Kenya. " +
      "A bill must go through first reading, second reading, committee stage and third reading as constitutional requirements.";

    const checked = await grounding.checkClaims({
      markdown: badDraft,
      sources: cov.sources,
      mode: "explain_simply",
    });

    expect(checked.unsupportedClaims).toBeGreaterThanOrEqual(2);
    expect(checked.markdown).toContain("(unverified)");

    const citeCheck = verifyAllCitationsAgainstSources(
      "Under Article 999, Parliament does X.",
      cov.sources,
    );
    expect(citeCheck.passed).toBe(false);
    expect(citeCheck.unverified).toContain("Article 999");
  });

  it("covers Constitutional Ch 4, 11, 16 and flags cross-unit traps (Contract, Legal Systems)", async () => {
    const ch4 = ensureEntityCoverage({
      question: "Explain Chapter 4 Bill of Rights and Chapter 16 amendments",
      sources: [],
      allSources: corpus.sources,
      maxTotal: 20,
    });
    expect(ch4.missing).toEqual([]);
    const ids = new Set(ch4.sources.map((s) => s.id));
    expect(ids.has("cok-art50")).toBe(true);
    expect(ids.has("cok-art255")).toBe(true);

    const grounding = createGroundingService();
    const trapRes = await grounding.checkClaims({
      markdown:
        "Under the Judicature Act, the reception date in Kenya is 1963. " +
        "An oral contract for the sale of land is always enforceable in Kenya.",
      sources: corpus.sources.filter((s) => s.unitId === "contract" || s.unitId === "legal-systems").slice(0, 5),
      mode: "explain_simply",
    });
    expect(trapRes.unsupportedClaims).toBeGreaterThanOrEqual(2);
    expect(trapRes.markdown).toContain("(unverified)");
  });
});
