import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { createGradingService } from "../src/services/grading.service.js";
import { createStudyService } from "../src/services/study.service.js";
import { createFakeStudyRepo } from "./helpers/fake-study-repo.js";

const corpus = JSON.parse(
  fs.readFileSync(new URL("../database/seeds/data/study-corpus.json", import.meta.url), "utf8"),
);
const seed = {
  studyUnits: corpus.units,
  legalSources: corpus.sources,
  caseBriefs: corpus.briefs,
  studyTopics: corpus.topics,
  quizQuestions: corpus.quizQuestions,
  pastPapers: corpus.pastPapers ?? [],
};
const ANSWER =
  "The issue is whether the advertisement was an offer. In Carlill v Carbolic Smoke Ball Co the court held a unilateral offer to the world can be accepted by performance. On these facts the deposit shows intention, therefore the company is bound.";

function setup(completeJson) {
  const aiProvider = { completeJson: vi.fn(completeJson) };
  const grader = createGradingService({ aiProvider, logger: { info() {}, warn() {} } });
  const repo = createFakeStudyRepo({ users: [], seed });
  const service = createStudyService({ repos: { study: repo }, grader });
  return { aiProvider, service };
}
const review = (service) =>
  service.reviewIrac("u1", {
    questionText: "Advise Mary whether the smoke ball advertisement bound the company.",
    unitId: "contract",
    answer: ANSWER,
  });

describe("AI examiner", () => {
  it("falls back to deterministic marking when the model is unavailable", async () => {
    const { service } = setup(async () => null);
    const r = await review(service);
    expect(r.marking).toBe("deterministic");
    expect(r.components).toHaveLength(4);
  });

  it("blends AI scores, clamps to maximum and keeps grounded feedback", async () => {
    const { service, aiProvider } = setup(async () => ({
      components: [
        { key: "issue", score: 99, feedback: "You framed the issue clearly." },
        { key: "rule", score: 6, feedback: "Good use of the unilateral offer rule." },
        { key: "application", score: 2, feedback: "Tie each fact to the rule." },
        { key: "conclusion", score: 3, feedback: "Clear conclusion." },
      ],
      strengths: ["Clear structure."],
      improvements: ["Address revocation of the offer."],
      overall: "A solid attempt.",
    }));
    const r = await review(service);
    expect(r.marking).toBe("ai");
    for (const c of r.components) expect(c.score).toBeLessThanOrEqual(c.max);
    expect(r.components[0].score).toBeLessThanOrEqual(5);
    expect(r.overall).toBe("A solid attempt.");
    expect(r.strengths).toEqual(["Clear structure."]);
    // The student's text is sent as untrusted data and the prompt names only verified sources.
    const call = aiProvider.completeJson.mock.calls[0][0];
    expect(call.userPrompt).toContain("<student_answer>");
    expect(call.systemPrompt).toMatch(/untrusted/i);
  });

  it("drops feedback that cites an authority outside the supplied sources", async () => {
    const { service } = setup(async () => ({
      components: [
        { key: "issue", score: 4, feedback: "Compare Donoghue v Stevenson [1932] AC 562 here." },
        { key: "rule", score: 6, feedback: "Fine." },
        { key: "application", score: 5, feedback: "Fine." },
        { key: "conclusion", score: 3, feedback: "Fine." },
      ],
      strengths: ["See Hedley Byrne & Co Ltd v Heller & Partners Ltd [1964] AC 465."],
      improvements: [],
      overall: "",
    }));
    const r = await review(service);
    const issue = r.components.find((c) => c.key === "issue");
    expect(issue.feedback).not.toMatch(/Donoghue/);
    expect(r.strengths).toEqual([]);
  });

  it("ignores a malformed completion", async () => {
    const { service } = setup(async () => ({ nonsense: true }));
    expect((await review(service)).marking).toBe("deterministic");
  });

  it("uses the AI verdict for short quiz answers and rules-based marking otherwise", async () => {
    const q = corpus.quizQuestions.find((x) => x.type === "short");
    const answer = "Article 159(2)(c) promotes mediation, arbitration and reconciliation.";
    const { service } = setup(async () => ({ correct: true, feedback: "Right provision." }));
    const r = await service.submitQuiz("u1", { questionId: q.id, answerText: answer });
    expect(r.correct).toBe(true);
    expect(r.feedback).toBe("Right provision.");
    const { service: plain } = setup(async () => null);
    const r2 = await plain.submitQuiz("u1", { questionId: q.id, answerText: answer });
    expect(r2.feedback).toBeUndefined();
  });
});
