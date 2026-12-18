import { describe, expect, it } from "vitest";
import { buildNotePdfBytes } from "../lib/note-pdf";

describe("note-pdf generator", () => {
  it("generates a valid multi-page PDF from markdown study notes", () => {
    const longBody = [
      "## Timothy Njoya v AG [2004]",
      "### Citation & Court",
      "*Timothy Njoya & 6 others v Attorney General & another* ([2004] eKLR).",
      "### Key Principles",
      ...Array.from({ length: 70 }, (_, i) => `- Principle ${i + 1}: Constituent power belongs to the sovereign people.`),
    ].join("\n\n");

    const bytes = buildNotePdfBytes({
      targetLabel: "Timothy Njoya v AG [2004]",
      createdAt: "2026-12-18T12:00:00Z",
      body: longBody,
    });
    const text = new TextDecoder("latin1").decode(bytes);

    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toMatch(/\/Count [2-9]/);
    expect(text).toContain("ONUS AI - STUDY NOTES");
    expect(text).toContain("Timothy Njoya v AG [2004]");
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
  });
});
