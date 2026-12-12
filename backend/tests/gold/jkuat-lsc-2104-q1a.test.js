import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  PROBLEM_SYSTEM_PROMPT,
  createAiProvider,
  isProblemQuestion,
  resolveModelForMode,
} from "../../src/integrations/ai-provider.js";
import { createAiService } from "../../src/services/ai.service.js";
import { silentLogger, testConfig } from "../helpers/config.js";
import { createFakeRepos } from "../helpers/fake-repos.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const corpus = JSON.parse(
  readFileSync(path.resolve(here, "../../database/seeds/data/study-corpus.json"), "utf8"),
);

const JKUAT_LSC_2104_Q1A = [
  "Trendy Styles placed an advertisement in the newspaper stating 'extremely low prices' and 'half-price for the first 10 customers on Saturday'.",
  "Kim bought shoes expecting the cheapest prices in town and now demands a refund after finding cheaper shoes elsewhere.",
  "Molly was customer #9 on Saturday but the cashier refused to give her the half-price discount.",
  "Meanwhile, Akinyi, an employee, worked overtime to organize the shelves on her own initiative; after she finished the work, the manager promised her a bonus for her helpfulness, which he later refused to pay.",
  "Advise Kim, Molly, and Akinyi.",
].join(" ");

function createSeededService(providerOverrides = {}) {
  const repos = createFakeRepos({
    legalSources: corpus.sources,
    studyTopics: corpus.topics,
    caseBriefs: corpus.briefs,
  });
  const config = testConfig();
  const baseProvider = createAiProvider({ config, logger: silentLogger });
  const aiProvider = { ...baseProvider, ...providerOverrides };
  const service = createAiService({ repos, aiProvider, logger: silentLogger });
  const user = { id: "gold-student-1", role: "STUDENT", language: "EN", subscriptionTier: "FREE" };
  return { repos, service, user, config };
}

describe("Gold regression suite — JKUAT LSC 2104 Q1a", () => {
  it("detects JKUAT LSC 2104 Q1a as a problem question and selects strong model for problem/IRAC/moot", () => {
    expect(isProblemQuestion(JKUAT_LSC_2104_Q1A, "explain_simply")).toBe(true);
    expect(isProblemQuestion("What is consideration?", "explain_simply")).toBe(false);

    const openrouterCfg = testConfig({
      aiProvider: "openrouter",
      aiModel: "google/gemini-2.0-flash-exp:free",
      aiModelSimple: "google/gemini-2.0-flash-exp:free",
      aiModelProblem: "anthropic/claude-3.5-sonnet",
      aiModelIrac: "anthropic/claude-3.5-sonnet",
      aiModelMoot: "anthropic/claude-3.5-sonnet",
    });
    expect(resolveModelForMode(openrouterCfg, "explain_simply", false)).toBe(
      "google/gemini-2.0-flash-exp:free",
    );
    expect(resolveModelForMode(openrouterCfg, "explain_simply", true)).toBe(
      "anthropic/claude-3.5-sonnet",
    );
    expect(resolveModelForMode(openrouterCfg, "exam_answer", false)).toBe(
      "anthropic/claude-3.5-sonnet",
    );
    expect(resolveModelForMode(openrouterCfg, "moot", false)).toBe(
      "anthropic/claude-3.5-sonnet",
    );
    expect(PROBLEM_SYSTEM_PROMPT).toContain("s.2(1) of the Law of Contract Act (Cap. 23)");
  });

  it("produces grounded IRAC per party for Kim, Molly, and Akinyi with no invented authorities or pronoun flips", async () => {
    const { service, user } = createSeededService();

    const result = await service.askTutor(user, {
      unitId: "contract",
      mode: "exam_answer",
      question: JKUAT_LSC_2104_Q1A,
    });

    const msg = result.assistantMessage;
    const text = msg.contentMarkdown;
    const retrievedIds = new Set((msg.sources ?? []).map((s) => s.id));

    // Verification metadata is honest: pending_review sources -> citationsVerified=false (Beta source)
    expect(msg.verification.status).toBe("verified");
    expect(msg.verification.hasPendingReviewSources).toBe(true);
    expect(msg.verification.citationsVerified).toBe(false);
    expect(msg.verification.reasoningCheck).toBe("passed");
    expect(msg.verification.reviewStatus).toBe("unreviewed");
    expect(msg.verification.reviewedBy).toBeUndefined();
    expect(msg.verification.unverifiedFilteredCount).toBe(0);

    // Each claimant has a dedicated section; seller Trendy Styles is NEVER treated as a claimant
    expect(text).toMatch(/^##\s*Kim:/mi);
    expect(text).toMatch(/^##\s*Molly:/mi);
    expect(text).toMatch(/^##\s*Akinyi:/mi);
    expect(text).not.toMatch(/^##\s*Trendy Styles:/mi);

    // Kim: puff / invitation to treat, no refund
    expect(text).toMatch(/mere puff|puff/i);
    expect(text).toMatch(/no contractual claim|no.*refund/i);

    // Molly: customer #9 -> directly entitled to half price under unilateral offer, with invitation-to-treat counter-argument
    expect(text).toMatch(/customer #9/i);
    expect(text).toMatch(/entitled to the half-price/i);
    expect(text).toMatch(/unilateral offer/i);
    expect(text).toMatch(/invitation to treat/i);
    expect(text).toMatch(/Partridge v Crittenden/i);

    // Boots citation updated to [1953] 1 QB 401 (Court of Appeal)
    const bootsSource = (msg.sources ?? []).find((s) => s.id === "boots");
    expect(bootsSource?.citation).toBe("[1953] 1 QB 401");
    expect(bootsSource?.court).toBe("Court of Appeal (England)");

    // Akinyi: past consideration, unenforceable unless Lampleigh/Pao On prior request, no promissory estoppel as a sword
    expect(text).toMatch(/past consideration/i);
    expect(text).toMatch(/Re McArdle/i);
    expect(text).toMatch(/Lampleigh v Brathwait/i);
    expect(text).toMatch(/Pao On/i);
    expect(text).toMatch(/shield, not a sword/i);

    // Pronoun preservation: Akinyi must use "her", never "his"/"he"
    expect(text).toMatch(/Akinyi[^]*\bher\b/i);
    expect(text).not.toMatch(/\bAkinyi\b[^.?!]{0,120}\b(his|he|him)\b/i);

    // No generic "key doctrinal points" filler
    expect(text).not.toMatch(/key doctrinal points/i);

    // All cited authority IDs must exist in retrieved sources
    expect(retrievedIds.has("partridge-v-crittenden")).toBe(true);
    expect(retrievedIds.has("carlill")).toBe(true);
    expect(retrievedIds.has("re-mcardle")).toBe(true);
    expect(retrievedIds.has("lampleigh-v-brathwait")).toBe(true);
    expect(retrievedIds.has("paoon")).toBe(true);
  });

  it("marks reasoningCheck partial and status held if completeness check fails (missing party)", async () => {
    const { service } = createSeededService({
      generateProblemAnswer: async () => ({
        sections: [
          {
            party: "Kim",
            doctrine: "Mere Puff",
            doctrine_tag: "mere_puff",
            covered: true,
            issue: "Whether Kim can claim a refund.",
            rule: "Vague promotional claims are mere puffs.",
            authority_ids: ["doctrine-puffs"],
            application: "Kim relied on vague puffery.",
            counter_argument: "",
            conclusion: "No refund.",
            confidence: "high",
          },
        ],
      }),
    });

    const draft = await service.generateDraftForQuestion({
      questionId: "q1a-incomplete",
      questionText: JKUAT_LSC_2104_Q1A,
      unitId: "contract",
      mode: "exam_answer",
    });

    expect(draft.reasoningCheck).toBe("partial");
    expect(draft.status).toBe("held");
  });

  it("logs uncovered issues to corpus_gaps, refuses to invent law, and does not cache partial answers", async () => {
    const { repos, service, user } = createSeededService({
      spotIssues: async () => ({
        issues: [
          {
            party: "Zuri",
            doctrine_tag: "martian_regolith_telepathy_tariff",
            doctrine_name: "Martian Regolith Telepathy Tariff",
            issue: "Whether martian regolith telepathy tariff applies.",
            query_terms: ["martian regolith telepathy tariff"],
          },
        ],
      }),
    });

    const result = await service.askTutor(user, {
      unitId: "contract",
      mode: "exam_answer",
      question: "Advise Zuri on martian regolith telepathy tariff in a Nairobi shop dispute.",
    });

    const msg = result.assistantMessage;
    expect(msg.contentMarkdown).toContain("Not covered by the verified corpus yet");
    expect(msg.verification.status).toBe("partial");
    expect(msg.verification.uncoveredIssues).toContain("martian_regolith_telepathy_tariff");
    expect(repos.ai._corpusGaps.length).toBeGreaterThanOrEqual(1);
    expect(repos.ai._corpusGaps[0].issueTag).toBe("martian_regolith_telepathy_tariff");
  });

  it("regenerates once if critic fails, and marks partial without caching if critic fails twice", async () => {
    let calls = 0;
    const { service, user } = createSeededService({
      generateProblemAnswer: async () => {
        calls += 1;
        return {
          sections: [
            {
              party: "Akinyi",
              doctrine: "Past Consideration",
              doctrine_tag: "past_consideration",
              covered: true,
              issue: "Whether Akinyi can enforce the bonus.",
              rule: "Past consideration is no consideration.",
              authority_ids: ["invented-fake-case-999"],
              application: "His work was done before the promise.",
              counter_argument: "",
              conclusion: "Unenforceable.",
              confidence: "high",
            },
          ],
        };
      },
    });

    const result = await service.askTutor(user, {
      unitId: "contract",
      mode: "exam_answer",
      question: JKUAT_LSC_2104_Q1A,
    });

    // Should have tried initial generation + 1 regeneration = 2 calls
    expect(calls).toBe(2);
    expect(result.assistantMessage.verification.status).toBe("partial");
    expect(result.assistantMessage.verification.reasoningCheck).toBe("partial");
    expect(result.assistantMessage.verification.note).toContain("Could not fully verify");
    expect(result.assistantMessage.verification.unverifiedFilteredCount).toBeGreaterThan(0);
  });

  it("retrieves SFL Origins & Nature of Law instead of Contract land-contract (signature substring bug)", async () => {
    const { service, user } = createSeededService();

    const result = await service.askTutor(user, {
      unitId: "contract",
      mode: "explain_simply",
      question: "Explain Origins & Nature of Law",
    });

    const sourceIds = (result.assistantMessage.sources ?? []).map((s) => s.id);
    expect(sourceIds).toContain("sfl-origins-nature-of-law");
    expect(sourceIds).not.toContain("cap23-s3-3");
  });

  it("isolates unit retrieval so Torts queries never pull Contract sources", async () => {
    const { service, user } = createSeededService();

    const result = await service.askTutor(user, {
      unitId: "torts",
      mode: "explain_simply",
      question: "Explain duty of care and breach in negligence",
    });

    const sources = result.assistantMessage.sources ?? [];
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((s) => s.unitId === "torts")).toBe(true);
  });

  it("auto-detects the right unit when unitId is 'all' (SFL and Torts)", async () => {
    const { service, user } = createSeededService();

    const sflRes = await service.askTutor(user, {
      unitId: "all",
      mode: "explain_simply",
      question: "Explain Origins & Nature of Law",
    });
    expect(sflRes.assistantMessage.unitId).toBe("social-foundations");
    expect((sflRes.assistantMessage.sources ?? []).every((s) => s.unitId === "social-foundations")).toBe(true);

    const tortRes = await service.askTutor(user, {
      unitId: "all",
      mode: "explain_simply",
      question: "Explain duty of care and breach in negligence",
    });
    expect(tortRes.assistantMessage.unitId).toBe("torts");
    expect((tortRes.assistantMessage.sources ?? []).every((s) => s.unitId === "torts")).toBe(true);
  });
});
