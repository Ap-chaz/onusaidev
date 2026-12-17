import { randomUUID } from "node:crypto";
import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { createAiService } from "../src/services/ai.service.js";
import { retrieveCourseNotes } from "../src/services/course-notes.service.js";
import { silentLogger } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const corpus = JSON.parse(
  fs.readFileSync(new URL("../database/seeds/data/study-corpus.json", import.meta.url), "utf8"),
);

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

const NOTE_CHUNKS = [
  {
    id: "n1",
    documentId: "doc1",
    pageNumber: 4,
    chunkOrder: 0,
    unitCode: "LAW 2101",
    unitName: "Law of Contract",
    materialTitle: "Contract lecture 3 notes",
    lectureDate: "2026-09-10",
    content:
      "The lecturer stressed that consideration must be sufficient but need not be adequate. Past consideration is no consideration, so a promise made after the act is unenforceable. Always apply the rule to the facts before concluding.",
  },
  {
    id: "n2",
    documentId: "doc2",
    pageNumber: 1,
    chunkOrder: 0,
    unitCode: "LAW 9999",
    unitName: "Criminal Law",
    materialTitle: "Criminal notes",
    lectureDate: null,
    content: "Consideration of mens rea and actus reus is central to criminal liability.",
  },
];

const repo = {
  findCourseNoteChunks: async ({ unitCode, unitName }) =>
    NOTE_CHUNKS.filter(
      (c) =>
        c.unitCode.toLowerCase() === String(unitCode ?? "").toLowerCase() ||
        c.unitName.toLowerCase() === String(unitName ?? "").toLowerCase(),
    ),
};

describe("retrieveCourseNotes", () => {
  it("returns labelled snippets from the matching unit only", async () => {
    const notes = await retrieveCourseNotes({
      lecturerRepo: repo,
      studyUnit: { code: "LAW 2101", name: "Law of Contract" },
      question: "Is past consideration valid consideration for a promise?",
    });
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toBe("Contract lecture 3 notes");
    expect(notes[0].lectureDate).toBe("2026-09-10");
    expect(notes[0].text).toMatch(/Past consideration/);
  });

  it("returns nothing for an unrelated question or an unmapped unit", async () => {
    expect(
      await retrieveCourseNotes({
        lecturerRepo: repo,
        studyUnit: { code: "LAW 2101", name: "Law of Contract" },
        question: "Explain the doctrine of separation of powers",
      }),
    ).toEqual([]);
    expect(
      await retrieveCourseNotes({
        lecturerRepo: repo,
        studyUnit: { code: "NOPE", name: "Nothing" },
        question: "Is past consideration valid consideration?",
      }),
    ).toEqual([]);
    expect(
      await retrieveCourseNotes({
        lecturerRepo: repo,
        studyUnit: null,
        question: "past consideration",
      }),
    ).toEqual([]);
  });
});

describe("askTutor with course notes", () => {
  it("attaches notes separately and keeps them out of the citation sources", async () => {
    const repos = createFakeRepos({ seed: corpus });
    repos.study.findUnitById = async () => ({
      id: "contract",
      slug: "contract",
      name: "Law of Contract",
      code: "LAW 2101",
    });
    repos.lecturer.findCourseNoteChunks = repo.findCourseNoteChunks;
    const provider = {
      providerName: "grounded",
      modelName: "grounded",
      resolveModel: () => "grounded",
      generateTutorAnswer: async () => ({
        contentMarkdown: "Past consideration is no consideration.",
        verification: { verificationStage: "verified", citationsVerified: true },
      }),
    };
    const ai = createAiService({ repos, aiProvider: provider, logger: silentLogger() });
    const res = await ai.askTutor(student, {
      unitId: "contract",
      mode: "explain_simply",
      question: "Is past consideration valid consideration for a promise?",
    });
    const msg = res.assistantMessage;
    expect(msg.courseNotes?.[0]?.title).toBe("Contract lecture 3 notes");
    expect(msg.sources.some((s) => s.id === "n1")).toBe(false);
    expect(msg.contentMarkdown).not.toMatch(/lecturer stressed/);
  });
});
