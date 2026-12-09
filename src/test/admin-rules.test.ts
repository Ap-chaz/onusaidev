import { beforeEach, describe, expect, it } from "vitest";
import { mockApi, resetMockState } from "@/mocks/legalData";
import * as study from "@/mocks/studyData";

beforeEach(() => {
  resetMockState();
  mockApi.login("", "", "admin");
});

describe("admin console rules", () => {
  it("records document edits in the history and the audit log", () => {
    const doc = mockApi.getDocuments().find((d) => d.type === "case");
    expect(doc).toBeTruthy();
    const next = mockApi.updateDocument(doc!.id, { treatment: "overruled", note: "Checked on Kenya Law" });
    expect(next.treatment).toBe("overruled");
    expect(next.history?.[0]?.change).toContain("treatment set to overruled");
    expect(study.getAuditEntries()[0]?.action).toBe("document.update");
  });
  it("only lets cases carry a treatment and rejects empty fields", () => {
    const statute = mockApi.getDocuments().find((d) => d.type === "statute")!;
    expect(() => mockApi.updateDocument(statute.id, { treatment: "good_law" })).toThrow(/Only cases/);
    expect(() => mockApi.updateDocument(statute.id, { title: "  " })).toThrow(/cannot be empty/);
  });
  it("blocks an admin from suspending themselves and rejects duplicate invites", () => {
    expect(() => study.updateAdminUser("demo-admin", { status: "suspended" })).toThrow(/yourself/);
    study.inviteUser({ name: "New Lecturer", email: "new@uni.example", role: "lecturer", institution: "KU" });
    expect(() => study.inviteUser({ name: "Again", email: "NEW@uni.example", role: "student", institution: "" })).toThrow(/already/);
  });
  it("validates usage limits and recalculates the budget share", () => {
    expect(() => study.updateUsageSettings({ dailyBudgetKes: 10 })).toThrow(/at least/);
    const before = study.getUsage();
    study.updateUsageSettings({ dailyBudgetKes: 100000 });
    expect(study.getUsage().budgetUsedPct).toBeLessThan(before.budgetUsedPct);
  });
  it("will not let an institution's seat limit fall below its members", () => {
    const inst = study.getInstitutions()[0]!;
    expect(() => study.updateInstitution(inst.id, { seatLimit: 1 })).toThrow(/seat limit/);
  });
  it("adds each eval run to the accuracy history", () => {
    const n = study.getEvalHistory().length;
    study.runEval();
    expect(study.getEvalHistory().length).toBe(n + 1);
  });
  it("assigns, classifies and resolves a flag", () => {
    const flag = mockApi.getFlags().find((f) => f.status === "open")!;
    const r = mockApi.reviewFlag(flag.id, { status: "resolved", reviewerNote: "Fixed the source", classification: "corpus_error", assigneeId: "demo-lecturer" });
    expect(r.status).toBe("resolved");
    expect(r.classification).toBe("corpus_error");
    expect(r.assigneeName).toBe("Advocate Grace Otieno");
    expect(r.resolvedAt).toBeTruthy();
  });
});
