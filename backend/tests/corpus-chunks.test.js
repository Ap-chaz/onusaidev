import { deflateSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { createFakeLecturerRepo } from "./helpers/fake-lecturer-repo.js";
import { indexPdfForCorpus } from "../src/services/lecturer.service.js";
import { chunkPdfPages, extractPdfPages } from "../src/utils/pdf.js";

/** Build a small valid PDF with one content stream per page. */
function makePdf(pageStreams, { compress = false } = {}) {
  const parts = [];
  const pageNums = pageStreams.map((_, i) => 3 + i * 2);
  parts.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj`);
  parts.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageStreams.length} >>\nendobj`,
  );
  pageStreams.forEach((stream, i) => {
    const pageNum = 3 + i * 2;
    const contentNum = pageNum + 1;
    parts.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /Contents ${contentNum} 0 R >>\nendobj`,
    );
    if (compress) {
      const deflated = deflateSync(Buffer.from(stream, "latin1"));
      parts.push(
        `${contentNum} 0 obj\n<< /Length ${deflated.length} /Filter /FlateDecode >>\nstream\n${deflated.toString("latin1")}\nendstream\nendobj`,
      );
    } else {
      parts.push(
        `${contentNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj`,
      );
    }
  });
  return Buffer.from(`%PDF-1.4\n${parts.join("\n")}\n%%EOF\n`, "latin1");
}

function pageStream(lines) {
  return `BT /F1 12 Tf 72 720 Td ${lines.map((l) => `(${l.replace(/[()\\]/g, "\\$&")}) Tj T*`).join(" ")} ET`;
}

describe("PDF text extraction and chunking", () => {
  it("extracts page text from plain and FlateDecode PDFs", () => {
    const pages = [
      pageStream(["The issue is whether a unilateral offer binds.", "It does, once conditions are met."]),
      pageStream(["Second page about consideration."]),
    ];
    for (const compress of [false, true]) {
      const extracted = extractPdfPages(makePdf(pages, { compress }));
      expect(extracted).toHaveLength(2);
      expect(extracted[0].pageNumber).toBe(1);
      expect(extracted[0].text).toContain("The issue is whether a unilateral offer binds.");
      expect(extracted[0].text).toContain("It does, once conditions are met.");
      expect(extracted[1].text).toContain("Second page about consideration.");
    }
  });

  it("returns empty page text for a scanned PDF with no text operators", () => {
    const scanned = makePdf(["q 100 0 0 100 0 0 cm /Im1 Do Q"]);
    const extracted = extractPdfPages(scanned);
    expect(extracted.every((p) => p.text.trim() === "")).toBe(true);
    expect(chunkPdfPages(extracted)).toEqual([]);
  });

  it("splits text into verbatim chunks of at most 1200 characters on paragraph boundaries", () => {
    const para = (label, n) => `${label} ` + `${"legal text ".repeat(Math.ceil(n / 11))}`.slice(0, n).trim() + ".";
    const text = [para("First", 500), para("Second", 500), para("Third", 700), para("Fourth", 300)].join("\n\n");
    const chunks = chunkPdfPages([{ pageNumber: 1, text }]);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.pageNumber).toBe(1);
      expect(c.content.length).toBeLessThanOrEqual(1200);
      expect(text).toContain(c.content);
      expect(c.content.length).toBeGreaterThanOrEqual(250);
    }
    expect(chunks.map((c) => c.chunkOrder)).toEqual(chunks.map((_, i) => i));
    expect(chunks.map((c) => c.content).join("\n\n")).toContain("Fourth");
  });

  it("splits a long paragraph without losing text", () => {
    const sentence = "Consideration must move from the promisee and must be of some value. ";
    const long = sentence.repeat(40).trim();
    const chunks = chunkPdfPages([{ pageNumber: 3, text: long }]);
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) {
      expect(c.pageNumber).toBe(3);
      expect(c.content.length).toBeLessThanOrEqual(1200);
      expect(long).toContain(c.content);
    }
    expect(chunks.map((c) => c.content).join(" ").replace(/\s+/g, " ")).toBe(long.replace(/\s+/g, " "));
  });
});

describe("lecturer PDF corpus indexing", () => {
  it("stores verbatim chunks with source file, page number and order", async () => {
    const lecRepo = createFakeLecturerRepo({ seed: {} });
    const pdf = makePdf([
      pageStream(["Page one paragraph about offer and acceptance."]),
      pageStream(["Page two paragraph about consideration."]),
    ]);
    const result = await indexPdfForCorpus({
      lecRepo,
      documentId: "mat-1",
      sourceFile: "lecture-notes.pdf",
      buffer: pdf,
    });
    expect(result.status).toBe("verbatim");
    expect(result.chunkCount).toBe(2);
    const rows = await lecRepo.listDocumentChunks("mat-1");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      documentId: "mat-1",
      sourceFile: "lecture-notes.pdf",
      pageNumber: 1,
      chunkOrder: 0,
      status: "verbatim",
    });
    expect(rows[0].content).toBe("Page one paragraph about offer and acceptance.");
    expect(rows[1]).toMatchObject({ pageNumber: 2, chunkOrder: 1 });
    expect(rows[1].content).toBe("Page two paragraph about consideration.");
  });

  it("marks scanned PDFs as needs OCR instead of storing empty chunks", async () => {
    const lecRepo = createFakeLecturerRepo({ seed: {} });
    const scanned = makePdf(["q 100 0 0 100 0 0 cm /Im1 Do Q"]);
    const result = await indexPdfForCorpus({
      lecRepo,
      documentId: "mat-scan",
      sourceFile: "scanned.pdf",
      buffer: scanned,
    });
    expect(result.status).toBe("needs_ocr");
    expect(result.chunkCount).toBe(0);
    const rows = await lecRepo.listDocumentChunks("mat-scan");
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("needs_ocr");
    expect(rows[0].content).toBe("");
  });
});
