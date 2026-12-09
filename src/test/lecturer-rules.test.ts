import { beforeEach, describe, expect, it } from "vitest";
import { mockApi, resetMockState } from "@/mocks/legalData";
import * as lec from "@/mocks/lecturerData";
import { clearAll } from "@/mocks/store";

beforeEach(async () => { clearAll(); resetMockState(); await mockApi.login("", "", "lecturer"); });

describe("lecturer portal rules", () => {
  it("blocks students", async () => {
    await mockApi.login("", "", "student");
    expect(() => lec.getClasses()).toThrow();
  });
  it("never exposes email of students who did not share", () => {
    const students = lec.getClasses().flatMap((c) => c.students);
    expect(students.some((s) => !s.sharesData)).toBe(true);
    expect(students.filter((s) => !s.sharesData).every((s) => s.email === undefined && /^Student \d+/.test(s.label))).toBe(true);
  });
  it("validates assignment dates and saves drafts", () => {
    const base = { classId: "c1", title: "T", instructions: "", unitId: "contract", caseIds: [], statutes: [], readingList: [], latePolicy: "closed" as const, status: "draft" as const };
    expect(() => lec.saveLecturerAssignment({ ...base, releaseAt: "2030-01-02T00:00:00Z", dueAt: "2030-01-01T00:00:00Z" })).toThrow(/after/);
    const a = lec.saveLecturerAssignment({ ...base, releaseAt: "2030-01-01T00:00:00Z", dueAt: "2030-01-02T00:00:00Z" });
    expect(a.status).toBe("draft");
    expect(() => lec.nudgeAssignment(a.id)).toThrow(/Publish/);
  });
  it("duplicates as a draft and nudges only unfinished students", () => {
    const d = lec.duplicateLecturerAssignment("la1");
    expect(d.status).toBe("draft");
    expect(lec.nudgeAssignment("la1").notified).toBe(22 - 9);
  });
  it("exams need questions and cannot be edited after release", () => {
    expect(() => lec.saveExam({ classId: "c1", title: "X", durationMins: 60, paperIds: [], custom: [] })).toThrow(/at least one/);
    const e = lec.saveExam({ classId: "c1", title: "X", durationMins: 60, paperIds: ["p1"], custom: [{ id: "q", text: "Q?", marks: 5 }] });
    expect(e.totalMarks).toBeGreaterThan(5);
    lec.releaseExam(e.id);
    expect(() => lec.saveExam({ id: e.id, classId: "c1", title: "X", durationMins: 60, paperIds: ["p1"], custom: [] })).toThrow(/no longer/);
  });
  it("marking keeps the lecturer mark separate and bounds it", () => {
    expect(() => lec.markSubmission("ms1", { mark: 99, comment: "" })).toThrow(/between/);
    const s = lec.markSubmission("ms1", { mark: 16, comment: "ok" });
    expect(s.lecturerMark).toBe(16);
    expect(s.aiMark).toBe(14);
    expect(lec.exportMarksCsv("c1")).toContain('"16"');
  });
  it("review requires a note unless approving", () => {
    expect(() => lec.reviewBrief("dunlop", { status: "rejected", note: "" })).toThrow(/note/);
    expect(lec.reviewBrief("dunlop", { status: "approved", note: "" }).history).toHaveLength(1);
  });
  it("materials only request admin review", () => {
    expect(lec.sendMaterialToAdmin("m1").status).toBe("sent_to_admin");
  });
});
