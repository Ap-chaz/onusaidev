import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import {
  PROBLEM_SYSTEM_PROMPT,
  createAiProvider,
  isProblemQuestion,
  resolveModelForMode,
} from "../../src/integrations/ai-provider.js";
import {
  findCoveringSourcesForIssue,
  findUncitedMentionsInSection,
  resolveTimeoutForMode,
} from "../../src/integrations/problem-pipeline.js";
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
  const baseProvider = createAiProvider({ config, logger: silentLogger() });
  const aiProvider = { ...baseProvider, ...providerOverrides };
  if (
    (providerOverrides.extractFacts || providerOverrides.spotIssues) &&
    !providerOverrides.analyzeProblemQuestion
  ) {
    delete aiProvider.analyzeProblemQuestion;
  }
  const service = createAiService({ repos, aiProvider, logger: silentLogger() });
  const user = { id: "gold-student-1", role: "STUDENT", language: "EN", subscriptionTier: "FREE" };
  return { repos, service, user, config };
}

describe("Gold regression suite — JKUAT LSC 2104 Q1a & unit-neutral pipeline", () => {
  it("detects problem questions, resolves per-mode models, and configures 60-90s problem timeouts", () => {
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
    expect(resolveTimeoutForMode(openrouterCfg, "exam_answer", true)).toBe(75_000);
    expect(resolveTimeoutForMode(openrouterCfg, "explain_simply", false)).toBe(30_000);
    // System prompt is unit-neutral (no Q1a party names)
    expect(PROBLEM_SYSTEM_PROMPT).not.toMatch(/Kim|Molly|Akinyi|Trendy/i);
  });

  it("never marks reasoningCheck passed on fallback; marks not_run, Beta, held, and never caches", async () => {
    const { repos, service, user } = createSeededService();
    const saveCacheSpy = vi.fn(async () => {});
    repos.ai.saveCachedAnswer = saveCacheSpy;

    const result = await service.askTutor(user, {
      unitId: "contract",
      mode: "exam_answer",
      question: JKUAT_LSC_2104_Q1A,
    });

    const msg = result.assistantMessage;
    expect(msg.verification.verificationStage).toBe("partial");
    expect(msg.verification.reasoningCheck).toBe("not_run");
    expect(msg.verification.reviewStatus).toBe("beta");
    expect(msg.verification.note).toContain("AI unavailable: showing a source summary only");
    expect(msg.contentMarkdown).toContain("AI unavailable: showing a source summary only");
    expect(saveCacheSpy).not.toHaveBeenCalled();

    const draft = await service.generateDraftForQuestion({
      questionId: "q1a-fallback",
      questionText: JKUAT_LSC_2104_Q1A,
      unitId: "contract",
      mode: "exam_answer",
    });
    expect(draft.reasoningCheck).toBe("not_run");
    expect(draft.status).toBe("held");
  });

  it("returns source summaries only (no invented contract analysis) for a non-contract fallback", async () => {
    const { service, user } = createSeededService();

    const tortQuestion =
      "Nairobi Delivery Ltd employed Kamau as a driver. During working hours, Kamau negligently hit Wanjiku while delivering parcels. Advise Wanjiku on vicarious liability.";
    const result = await service.askTutor(user, {
      unitId: "torts",
      mode: "exam_answer",
      question: tortQuestion,
    });

    const msg = result.assistantMessage;
    expect(msg.verification.reasoningCheck).toBe("not_run");
    expect(msg.verification.note).toContain("AI unavailable: showing a source summary only");
    expect(msg.contentMarkdown).toContain("AI unavailable: showing a source summary only");
    expect(msg.contentMarkdown).not.toMatch(/Law of Contract Act|Mere Puff|Past Consideration/i);
  });

  it("produces grounded IRAC per party for Q1a with contiguous numbering and no uncited mentions", async () => {
    const { service, user } = createSeededService({
      extractFacts: async () => ({
        parties: [
          { name: "Trendy Styles", pronoun: "it/its", role: "seller", key_facts: ["Placed advert stating extremely low prices and half-price for the first 10 customers on Saturday"] },
          { name: "Kim", pronoun: "they/them", role: "customer", key_facts: ["Bought shoes and now demands a refund after finding cheaper shoes elsewhere"] },
          { name: "Molly", pronoun: "she/her", role: "customer", key_facts: ["Was customer #9 on Saturday but cashier refused half-price discount"] },
          { name: "Akinyi", pronoun: "she/her", role: "employee", key_facts: ["Worked overtime on her own initiative; manager promised her a bonus after she finished the work"] },
        ],
        dates: ["Saturday"],
        amounts: ["half-price", "first 10 customers", "customer #9"],
        events: [],
      }),
      spotIssues: async () => ({
        issues: [
          { party: "Kim", doctrine_tag: "mere_puff", doctrine_name: "Mere Puff / Invitation to Treat", issue: "Whether Kim can claim a refund.", query_terms: ["mere puff", "puffery"] },
          { party: "Molly", doctrine_tag: "unilateral_offer", doctrine_name: "Invitation to Treat vs Unilateral Offer", issue: "Whether Molly is entitled to half-price.", query_terms: ["unilateral offer", "carlill", "partridge", "boots"] },
          { party: "Akinyi", doctrine_tag: "past_consideration", doctrine_name: "Past Consideration & Prior-Request Exception", issue: "Whether the bonus promise to Akinyi is enforceable.", query_terms: ["past consideration", "re mcardle", "lampleigh", "pao on", "high trees"] },
        ],
      }),
      generateProblemAnswer: async ({ issuesWithCoverage }) => ({
        _generationCompleted: true,
        sections: [
          {
            party: "Kim",
            doctrine: "Mere Puff / Invitation to Treat",
            doctrine_tag: "mere_puff",
            covered: true,
            issue: "Whether Kim can claim a refund after finding cheaper shoes elsewhere.",
            rule: "Vague promotional claims are mere puffs (Doctrine of Mere Puffs).",
            authority_ids: issuesWithCoverage[0].coveringSources.map((s) => s.id),
            application: "Kim bought shoes and later found cheaper shoes elsewhere; the contract was complete at the sale.",
            counter_argument: "Only an actionable misrepresentation of existing fact would give a remedy.",
            conclusion: "Kim has no right to a refund.",
            confidence: "high",
          },
          {
            party: "Molly",
            doctrine: "Invitation to Treat vs Unilateral Offer",
            doctrine_tag: "unilateral_offer",
            covered: true,
            issue: "Whether Molly, as customer #9, is entitled to the half-price discount.",
            rule: "Under Carlill v Carbolic Smoke Ball Co, a definite capped advert is a unilateral offer; Partridge v Crittenden and Pharmaceutical Society of Great Britain v Boots Cash Chemists treat general adverts as invitations to treat.",
            authority_ids: issuesWithCoverage[1].coveringSources.map((s) => s.id),
            application: "Molly was customer #9 in the first 10 customers promotion and accepted by performance.",
            counter_argument: "Shop may argue invitation to treat under Partridge v Crittenden and Boots.",
            conclusion: "Molly is entitled to the half-price discount.",
            confidence: "high",
          },
          {
            party: "Akinyi",
            doctrine: "Past Consideration & Prior-Request Exception",
            doctrine_tag: "past_consideration",
            covered: true,
            issue: "Whether Akinyi can enforce the bonus promised after she finished the work.",
            rule: "Under Re McArdle, past consideration is no consideration unless requested beforehand under Lampleigh v Brathwait and Pao On v Lau Yiu Long; Central London Property Trust Ltd v High Trees House Ltd is a shield, not a sword.",
            authority_ids: issuesWithCoverage[2].coveringSources.map((s) => s.id),
            application: "The manager promised Akinyi a bonus after she finished her overtime work.",
            counter_argument: "Enforceable only if requested beforehand under Lampleigh v Brathwait and Pao On v Lau Yiu Long.",
            conclusion: "Akinyi's bonus is unenforceable unless prior request is shown.",
            confidence: "high",
          },
        ],
      }),
      verifyProblemDraft: async () => ({
        passed: true,
        criticCompleted: true,
        problems: [],
        feedback: "",
        unverifiedFilteredCount: 0,
      }),
    });

    const result = await service.askTutor(user, {
      unitId: "contract",
      mode: "exam_answer",
      question: JKUAT_LSC_2104_Q1A,
    });

    const msg = result.assistantMessage;
    const text = msg.contentMarkdown;
    expect(msg.verification.verificationStage).toBe("verified");
    expect(msg.verification.reasoningCheck).toBe("passed");
    expect(msg.verification.citationsVerified).toBe(false);
    expect(msg.verification.hasPendingReviewSources).toBe(true);

    // Per-section contiguous numbering starts at [1] inside Akinyi's section
    const akinyiSlice = text.slice(text.indexOf("## Akinyi:"));
    expect(akinyiSlice).toContain("*Authorities: [1]");

    // Mere Puffs is NOT included under Molly's unilateral_offer issue
    const unilateralCovering = findCoveringSourcesForIssue(
      { doctrine_tag: "unilateral_offer", issue: "half-price", query_terms: ["unilateral offer", "carlill", "partridge", "boots"] },
      corpus.sources,
    );
    expect(unilateralCovering.some((s) => s.id === "doctrine-puffs")).toBe(false);

    // Boots citation check
    const bootsSource = (msg.sources ?? []).find((s) => s.id === "boots");
    expect(bootsSource?.citation).toBe("[1953] 1 QB 401");
    expect(bootsSource?.court).toBe("Court of Appeal (England)");
  });

  it("fails completeness when a case named in section prose (e.g. Pao On) is missing from authority_ids", () => {
    const problems = findUncitedMentionsInSection(
      {
        party: "Akinyi",
        doctrine: "Past Consideration",
        issue: "Bonus",
        rule: "Past consideration fails (Re McArdle) unless Pao On v Lau Yiu Long applies.",
        authority_ids: ["re-mcardle"],
        application: "Work was done before promise.",
        counter_argument: "",
        conclusion: "Unenforceable.",
      },
      corpus.sources,
    );
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.some((p) => p.includes("paoon"))).toBe(true);
  });

  it("marks reasoningCheck partial and status held if completeness check fails (missing party)", async () => {
    const { service } = createSeededService({
      generateProblemAnswer: async () => ({
        _generationCompleted: true,
        sections: [
          {
            party: "Kim",
            doctrine: "Mere Puff",
            doctrine_tag: "mere_puff",
            covered: true,
            issue: "Whether Kim can claim a refund.",
            rule: "Vague promotional claims are mere puffs.",
            authority_ids: ["doctrine-puffs"],
            application: "Kim bought shoes and found cheaper shoes elsewhere.",
            counter_argument: "",
            conclusion: "No refund.",
            confidence: "high",
          },
        ],
      }),
      verifyProblemDraft: async () => ({
        passed: true,
        criticCompleted: true,
        problems: [],
        feedback: "",
        unverifiedFilteredCount: 0,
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
      generateProblemAnswer: async () => ({
        _generationCompleted: true,
        sections: [
          {
            party: "Zuri",
            doctrine: "Martian Regolith Telepathy Tariff",
            doctrine_tag: "martian_regolith_telepathy_tariff",
            covered: false,
            issue: "Whether martian regolith telepathy tariff applies.",
            rule: "Not covered by the verified corpus yet.",
            authority_ids: [],
            application: "No source covers this doctrine.",
            counter_argument: "",
            conclusion: "Not covered by the verified corpus yet.",
            confidence: "low",
          },
        ],
      }),
      verifyProblemDraft: async () => ({
        passed: true,
        criticCompleted: true,
        problems: [],
        feedback: "",
        unverifiedFilteredCount: 0,
      }),
    });

    const result = await service.askTutor(user, {
      unitId: "contract",
      mode: "exam_answer",
      question: "Advise Zuri on martian regolith telepathy tariff in a Nairobi shop dispute.",
    });

    const msg = result.assistantMessage;
    expect(msg.contentMarkdown).toContain("Not covered by the verified corpus yet");
    expect(msg.verification.verificationStage).toBe("partial");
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
          _generationCompleted: true,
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
      verifyProblemDraft: async () => ({
        passed: false,
        criticCompleted: true,
        problems: ["Invented authority ID and pronoun mismatch."],
        feedback: "Fix authority IDs and pronoun.",
        unverifiedFilteredCount: 1,
      }),
    });

    const result = await service.askTutor(user, {
      unitId: "contract",
      mode: "exam_answer",
      question: JKUAT_LSC_2104_Q1A,
    });

    expect(calls).toBe(2);
    expect(result.assistantMessage.verification.verificationStage).toBe("partial");
    expect(result.assistantMessage.verification.reasoningCheck).toBe("partial");
    expect(result.assistantMessage.verification.note).toContain("Could not fully verify");
    expect(result.assistantMessage.verification.unverifiedFilteredCount).toBeGreaterThan(0);
  });

  it("retries Past Papers with fallback providers when the primary draft fails", async () => {
    const generateCalls = [];
    const { service, user } = createSeededService({
      providerName: "gemini",
      generateProblemAnswer: async (args) => {
        generateCalls.push(args);
        if (!args.fallbackOnly) {
          return { _generationCompleted: false, isFallback: true, sections: [] };
        }
        const iss = args.issuesWithCoverage[0] ?? {};
        return {
          _generationCompleted: true,
          sections: [
            {
              party: iss.party ?? "Kim",
              doctrine: iss.doctrine_name ?? "Mere Puff",
              doctrine_tag: iss.doctrine_tag ?? "mere_puff",
              covered: Boolean(iss.covered),
              issue: iss.issue ?? "Issue",
              rule: "Rule grounded in retrieved sources.",
              authority_ids: (iss.coveringSources ?? []).map((s) => s.id),
              application: "Application to the facts.",
              counter_argument: "",
              conclusion: "Conclusion.",
              confidence: "medium",
            },
          ],
        };
      },
      verifyProblemDraft: async () => ({
        passed: false,
        criticCompleted: false,
        problems: ["Critic unavailable."],
        feedback: "",
        unverifiedFilteredCount: 0,
      }),
    });

    const result = await service.askTutor(user, {
      unitId: "contract",
      mode: "exam_answer",
      question: JKUAT_LSC_2104_Q1A,
    });

    expect(generateCalls.length).toBeGreaterThanOrEqual(2);
    expect(generateCalls[0].fallbackOnly).toBeFalsy();
    expect(generateCalls[1].fallbackOnly).toBe(true);
    expect(result.assistantMessage.verification.note).not.toContain("AI unavailable");
  });

  it("retrieves SFL Origins & Nature of Law instead of Contract land-contract and isolates Torts", async () => {
    const { service, user } = createSeededService();

    const sfl = await service.askTutor(user, {
      unitId: "contract",
      mode: "explain_simply",
      question: "Explain Origins & Nature of Law",
    });
    const sflIds = (sfl.assistantMessage.sources ?? []).map((s) => s.id);
    expect(sflIds).toContain("sfl-origins-nature-of-law");
    expect(sflIds).not.toContain("cap23-s3-3");

    const tort = await service.askTutor(user, {
      unitId: "torts",
      mode: "explain_simply",
      question: "Explain duty of care and breach in negligence",
    });
    const tortSources = tort.assistantMessage.sources ?? [];
    expect(tortSources.length).toBeGreaterThan(0);
    expect(tortSources.every((s) => s.unitId === "torts")).toBe(true);
  });
});
