import { describe, expect, it } from "vitest";
import { buildAnswer, mockApi } from "@/mocks/legalData";
describe("Onus source-grounded demo rules", () => {
  it("refuses the imaginary Supreme Court case without a fabricated citation", () => {
    const answer = buildAnswer(
      "What did the Supreme Court rule in Republic v Imaginary Test Case 2099?",
      "constitutional",
      "exam_answer",
    );
    expect(answer.verification?.verificationStage).toBe("not_found");
    expect(answer.sources).toEqual([]);
    expect(answer.contentMarkdown).toBe(
      "I couldn't verify a source for that in the current Kenyan law corpus",
    );
  });
  it("provides the actual constitutional provision for the Article 50 topic", () => {
    const answer = buildAnswer(
      "Explain Article 50 fair hearing",
      "constitutional",
      "explain_simply",
    );
    expect(answer.verification?.verificationStage).toBe("verified");
    expect(answer.sources?.[0]?.citation).toBe("Article 50(1)");
    expect(answer.contentMarkdown).toContain("Article 47");
  });
  it("refuses topics outside the supported corpus", () => {
    for (const q of [
      "Explain the law on cryptocurrency taxation in Kenya",
      "Explain promissory estoppel in Kenyan law",
    ])
      expect(buildAnswer(q, "contract", "explain_simply").verification.verificationStage).toBe("not_found");
  });
  it("covers privity with an English authority and flags that exceptions are not covered", () => {
    const answer = buildAnswer("Explain privity of contract", "contract", "explain_simply");
    expect(answer.sources[0]?.id).toBe("dunlop");
    expect(answer.contentMarkdown).toContain("general rule only");
  });
  it("supports Socratic mode: asks first, then reveals the rule on the follow-up", () => {
    const first = buildAnswer("Explain Muruatetu", "constitutional", "socratic");
    expect(first.contentMarkdown).toContain("Let's reason it out");
    expect(first.contentMarkdown).not.toContain("declared");
    const reveal = buildAnswer("The judge cannot hear mitigation", "constitutional", "socratic", {
      lastTopicId: first.topicId ?? "",
      lastMode: "socratic",
    });
    expect(reveal.contentMarkdown).toContain("right direction");
  });
  it("supports Moot mode with counter-authorities and bench questions", () => {
    const a = buildAnswer("My injunction application relies on Giella", "civil-litigation", "moot");
    expect(a.contentMarkdown).toContain("Opposing counsel");
    expect(a.contentMarkdown).toContain("Questions from the bench");
  });
  it("answers in Kiswahili and keeps the verified sources", () => {
    const a = buildAnswer("Explain Article 50", "constitutional", "explain_simply", { language: "sw" });
    expect(a.contentMarkdown).toContain("Tufafanue wazi");
    expect(a.sources.length).toBeGreaterThan(0);
  });
  it("marks Muruatetu as narrowed rather than plainly good law", () => {
    const a = buildAnswer("Explain Muruatetu", "constitutional", "explain_simply");
    expect(a.sources[0]?.treatmentStatus).toBe("distinguished");
    expect(a.contentMarkdown).toContain("2021");
  });
  it("does not present an English case as a Kenyan judgment", () => {
    const answer = buildAnswer("Explain Carlill", "contract", "case_brief");
    expect(answer.sources?.[0]?.court).toBe("Court of Appeal (England)");
    expect(answer.contentMarkdown).toContain("not a Kenyan judgment");
  });
  it("uses the requested issue-rule-application-conclusion answer mode", () => {
    const answer = buildAnswer("Explain Article 50", "constitutional", "exam_answer");
    for (const heading of ["## Issue", "## Rule", "## Application", "## Conclusion"])
      expect(answer.contentMarkdown).toContain(heading);
  });
  it("prevents student access to corpus administration", () => {
    mockApi.login("", "", "student");
    expect(() => mockApi.getDocuments()).toThrow("administrators only");
    mockApi.logout();
  });
  it("requires a signed-in user to ask a tutor question", () => {
    mockApi.logout();
    expect(() =>
      mockApi.askTutor({
        unitId: "contract",
        mode: "explain_simply",
        question: "Offer and acceptance",
      }),
    ).toThrow("sign in");
  });
  it("stores flags for admin review and resolves them with a correction note", () => {
    mockApi.login("", "", "student");
    const response = mockApi.askTutor({
      unitId: "constitutional",
      mode: "explain_simply",
      question: "Explain Article 50",
    });
    const flag = mockApi.flagAnswer({
      messageId: response.assistantMessage.id,
      reason: "incomplete_rule",
      notes: "Review this rule",
    });
    mockApi.switchRole("admin");
    expect(mockApi.getFlags().find((f) => f.id === flag.id)?.status).toBe("open");
    mockApi.reviewFlag(flag.id, { status: "resolved", reviewerNote: "Correction checked" });
    expect(mockApi.getFlags().find((f) => f.id === flag.id)?.reviewerNote).toBe(
      "Correction checked",
    );
    mockApi.logout();
  });
  it("lets lecturers see flags but not the corpus registry", () => {
    mockApi.login("", "", "lecturer");
    expect(() => mockApi.getFlags()).not.toThrow();
    expect(() => mockApi.getDocuments()).toThrow("administrators only");
    mockApi.logout();
  });
  it("keeps added metadata pending rather than falsely claiming it was indexed", () => {
    mockApi.login("", "", "admin");
    const doc = mockApi.addDocument({
      title: "Review document",
      type: "statute",
      unitId: "contract",
      citation: "Demo citation",
      courtOrBody: "Parliament",
      year: 2026,
      licenceNote: "Pending confirmation",
      sourceUrl: "https://new.kenyalaw.org",
    });
    expect(doc.status).toBe("pending_review");
    expect(doc.chunkCount).toBe(0);
    mockApi.logout();
  });
});

describe("Study modules", () => {
  it("runs the eval suite with honest coverage gaps and no fabricated 100%", async () => {
    const { runEval } = await import("@/mocks/studyData");
    mockApi.login("", "", "admin");
    const run = runEval();
    expect(run.total).toBeGreaterThanOrEqual(36);
    expect(run.passRate).toBeLessThan(100);
    expect(run.passRate).toBeGreaterThan(85);
    mockApi.logout();
  });
  it("marks an IRAC answer and names the missed authorities", async () => {
    const { reviewIrac } = await import("@/mocks/studyData");
    mockApi.login("", "", "student");
    const r = reviewIrac({
      paperId: "p1",
      unitId: "contract",
      questionText: "q",
      answer:
        "The issue is whether Njeri's promise is enforceable. The rule is that consideration is a benefit or detriment. In the present case the repair was done earlier. Therefore the promise likely fails.",
    });
    expect(r.components.map((c) => c.key)).toEqual(["issue", "rule", "application", "conclusion"]);
    expect(r.missedAuthorities.some((s) => s.id === "roscorla")).toBe(true);
    mockApi.logout();
  });
  it("simulates an M-Pesa STK push to confirmation and upgrades the plan", async () => {
    const { initiateStk, getStkStatus } = await import("@/mocks/studyData");
    mockApi.login("", "", "student");
    expect(() => initiateStk({ phone: "12345", plan: "exam_crunch" })).toThrow("valid Safaricom");
    const start = initiateStk({ phone: "+254 712 345 678", plan: "exam_crunch" });
    expect(start.state).toBe("pending");
    getStkStatus(start.checkoutId);
    getStkStatus(start.checkoutId);
    const done = getStkStatus(start.checkoutId);
    expect(done.state).toBe("confirmed");
    expect(mockApi.me()?.subscriptionTier).toBe("exam_crunch");
    mockApi.logout();
  });
  it("builds a citation graph around Muruatetu", async () => {
    const { getCitationGraph } = await import("@/mocks/studyData");
    mockApi.login("", "", "student");
    const g = getCitationGraph("muruatetu");
    expect(g.authorities.length).toBeGreaterThan(0);
    expect(g.citedBy.some((l) => l.node.id === "muruatetu-2021")).toBe(true);
    mockApi.logout();
  });
});
