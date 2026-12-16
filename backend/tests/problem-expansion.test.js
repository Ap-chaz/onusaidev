import { randomUUID } from "node:crypto";
import fs from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { createAiService } from "../src/services/ai.service.js";
import { silentLogger } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const corpus = JSON.parse(
  fs.readFileSync(new URL("../database/seeds/data/study-corpus.json", import.meta.url), "utf8"),
);

const QUESTION =
  "Philip advertised his house for Kshs. 3,700,000. Jim offered Kshs. 3,670,000. On Monday Philip wrote offering it for Kshs. 3,680,500, open until Friday noon. On Wednesday evening Jim's brother Garrett told him Philip's son-in-law had bought the house earlier that day. Jim immediately posted a letter accepting Kshs. 3,680,500. Philip replied 'You are too late.' Advise Jim.";

const student = {
  id: randomUUID(),
  email: "s@onus.test",
  fullName: "Student",
  role: "STUDENT",
  status: "ACTIVE",
  studyLevel: "KSL_ATP",
  language: "EN",
  subscriptionTier: "FREE",
};

const SPOTTED = [
  {
    party: "Jim",
    doctrine_tag: "revocation_via_third_party",
    doctrine_name: "Revocation via third party",
    issue: "Whether Garrett's information revoked Philip's offer.",
    query_terms: ["revocation", "third party", "offer"],
  },
  {
    party: "Jim",
    doctrine_tag: "revocation_before_deadline",
    doctrine_name: "Revocation before deadline",
    issue: "Whether Philip could revoke before Friday noon without consideration.",
    query_terms: ["revoke", "consideration", "open"],
  },
  {
    party: "Jim",
    doctrine_tag: "postal_rule",
    doctrine_name: "Postal rule",
    issue: "Whether the posted acceptance formed a contract.",
    query_terms: ["postal rule", "acceptance", "posting"],
  },
];

function setup() {
  const repos = createFakeRepos({
    users: [student],
    legalSources: corpus.sources,
    caseBriefs: corpus.briefs,
    graphNodes: corpus.graphNodes,
    graphEdges: corpus.graphEdges,
    studyTopics: corpus.topics,
  });
  const captured = {};
  const provider = {
    providerName: "openai",
    modelName: "test-model",
    resolveModel: () => "test-model",
    analyzeProblemQuestion: async () => ({
      facts: {
        parties: [{ name: "Jim", role: "buyer", key_facts: ["posted acceptance"] }],
        dates: [],
        amounts: [],
        events: [],
      },
      issues: SPOTTED,
    }),
    generateProblemAnswer: vi.fn(async (args) => {
      captured.args = args;
      return {
        _generationCompleted: true,
        sections: [
          {
            party: "Jim",
            doctrine: "Revocation via third party",
            doctrine_tag: "revocation_via_third_party",
            covered: true,
            issue: "Whether Garrett's information revoked the offer.",
            rule: "Reliable information that the offeror has sold to another revokes the offer (Dickinson v Dodds (1876) 2 Ch D 463).",
            authority_ids: ["dickinson"],
            application: "Jim learned of the sale before posting.",
            counter_argument: "",
            conclusion: "The offer was revoked.",
            confidence: "high",
          },
          {
            party: "Jim",
            doctrine: "Revocation before deadline",
            doctrine_tag: "revocation_before_deadline",
            covered: true,
            issue: "Whether Philip could revoke before Friday noon.",
            rule: "A promise to keep an offer open is not binding without consideration (Routledge v Grant (1828) 4 Bing 653).",
            authority_ids: ["routledge"],
            application: "Jim gave no consideration to keep it open.",
            counter_argument: "",
            conclusion: "Philip could revoke.",
            confidence: "high",
          },
          {
            party: "Jim",
            doctrine: "Postal rule",
            doctrine_tag: "postal_rule",
            covered: true,
            issue: "Whether the posted acceptance formed a contract.",
            rule: "Acceptance is complete on posting only while the offer subsists (Adams v Lindsell (1818) 1 B & Ald 681).",
            authority_ids: ["adams-lindsell"],
            application: "The offer had ended before posting.",
            counter_argument: "",
            conclusion: "No contract.",
            confidence: "high",
          },
        ],
      };
    }),
    verifyProblemDraft: async () => ({
      passed: true,
      criticCompleted: true,
      problems: [],
      feedback: "",
      unverifiedFilteredCount: 0,
    }),
    generateTutorAnswer: async () => ({ contentMarkdown: "x", verification: {} }),
  };
  const ai = createAiService({ repos, aiProvider: provider, logger: silentLogger() });
  return { ai, captured };
}

describe("problem pipeline: per-issue retrieval and graph expansion", () => {
  it("adds the counter-offer issue with Hyde v Wrench, and lets Routledge serve the deadline issue", async () => {
    const { ai, captured } = setup();
    await ai.askTutor(student, { unitId: "contract", mode: "exam_answer", question: QUESTION });
    const { issuesWithCoverage, sources } = captured.args;

    const counter = issuesWithCoverage.find((i) => i.doctrine_tag === "counter_offer");
    expect(counter, "counter-offer issue added").toBeTruthy();
    expect(counter.supplementary).toBe(true);
    expect(sources.map((s) => s.id)).toContain("hyde");

    const deadline = issuesWithCoverage.find(
      (i) => i.doctrine_tag === "revocation_before_deadline",
    );
    const allowed = [...deadline.coveringSources, ...(deadline.relatedSources ?? [])].map(
      (s) => s.id,
    );
    expect(allowed).toContain("routledge");

    // the three AI-spotted issues are still present, and supplementary ones are capped
    for (const s of SPOTTED) {
      expect(issuesWithCoverage.map((i) => i.doctrine_tag)).toContain(s.doctrine_tag);
    }
    expect(issuesWithCoverage.filter((i) => i.supplementary).length).toBeLessThanOrEqual(2);
  });

  it("no longer reports a partial reasoning check when the model uses a related authority", async () => {
    const { ai } = setup();
    const out = await ai.askTutor(student, {
      unitId: "contract",
      mode: "exam_answer",
      question: QUESTION,
    });
    const v = out.assistantMessage.verification;
    expect(v.note ?? "").not.toMatch(/not retrieved for that issue/);
    expect(v.reasoningCheck).toBe("passed");
  });
});
