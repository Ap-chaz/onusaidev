import { describe, expect, it } from "vitest";

import { indexMissingCourseNotes } from "../scripts/index-course-notes.js";
import { silentLogger } from "./helpers/config.js";
import { createFakeLecturerRepo } from "./helpers/fake-lecturer-repo.js";

function pdfWith(text) {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n%%EOF\n`,
    "latin1",
  );
}

describe("indexMissingCourseNotes", () => {
  it("indexes published materials without chunks and survives missing files", async () => {
    const rows = [
      { id: "m1", title: "Lecture 1", storage_key: "k1", original_filename: "l1.pdf" },
      { id: "m2", title: "Lecture 2", storage_key: "gone", original_filename: "l2.pdf" },
    ];
    const pool = { execute: async () => [rows] };
    const lecRepo = createFakeLecturerRepo();
    const storage = {
      readObject: async (key) =>
        key === "k1"
          ? pdfWith("Consideration must be sufficient but need not be adequate in contract law.")
          : null,
    };
    const summary = await indexMissingCourseNotes({
      pool,
      lecRepo,
      storage,
      logger: silentLogger(),
    });
    expect(summary).toMatchObject({ candidates: 2, indexed: 1, missingFile: 1, failed: 0 });
    const chunks = await lecRepo.listDocumentChunks("m1");
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[0].content).toMatch(/Consideration/);
  });
});
