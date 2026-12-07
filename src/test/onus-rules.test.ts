import { describe, expect, it } from "vitest";
import { buildAnswer, mockApi } from "@/mocks/legalData";
describe("Onus source-grounded demo rules", () => {
  it("refuses the imaginary Supreme Court case without a fabricated citation", () => {
    const answer = buildAnswer(
      "What did the Supreme Court rule in Republic v Imaginary Test Case 2099?",
      "constitutional",
      "exam_answer",
    );
    expect(answer.verification?.status).toBe("not_found");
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
    expect(answer.verification?.status).toBe("verified");
    expect(answer.sources?.[0]?.citation).toBe("Article 50(1)");
    expect(answer.contentMarkdown).toContain("Article 47");
  });
  it("refuses topics outside the small supported corpus", () => {
    expect(
      buildAnswer("Explain exceptions to privity of contract", "contract", "explain_simply")
        .verification?.status,
    ).toBe("not_found");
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
