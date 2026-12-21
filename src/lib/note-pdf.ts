/**
 * Minimal dependency-free PDF 1.4 generator for Onus AI study notes.
 * Produces a valid multi-page A4 PDF with Helvetica / Helvetica-Bold typography.
 */

function toWinAnsiSafe(text: string): string {
  return String(text ?? "")
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u2014/g, " -- ")
    .replace(/\u2013/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u2022/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E]/g, "");
}

function escapePdfString(text: string): string {
  return toWinAnsiSafe(text)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/`(.+?)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
}

function wrapLine(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    if (!line) {
      line = w;
    } else if (line.length + 1 + w.length <= maxChars) {
      line += ` ${w}`;
    } else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  return out;
}

interface PdfLine {
  text: string;
  font: "F1" | "F2";
  size: number;
  x: number;
  gapBefore: number;
  lineHeight: number;
}

function layoutMarkdownLines(body: string): PdfLine[] {
  const out: PdfLine[] = [];
  const rawLines = String(body ?? "").split(/\r?\n/);

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      out.push({ text: "", font: "F1", size: 10.5, x: 48, gapBefore: 4, lineHeight: 8 });
      continue;
    }

    if (/^#{1,2}\s+/.test(trimmed)) {
      const content = stripInlineMarkdown(trimmed.replace(/^#{1,2}\s+/, ""));
      const wrapped = wrapLine(content, 66);
      wrapped.forEach((w, idx) =>
        out.push({
          text: w,
          font: "F2",
          size: 13.5,
          x: 48,
          gapBefore: idx === 0 ? 10 : 0,
          lineHeight: 18,
        }),
      );
      continue;
    }

    if (/^###\s+/.test(trimmed)) {
      const content = stripInlineMarkdown(trimmed.replace(/^###\s+/, ""));
      const wrapped = wrapLine(content, 76);
      wrapped.forEach((w, idx) =>
        out.push({
          text: w,
          font: "F2",
          size: 11.5,
          x: 48,
          gapBefore: idx === 0 ? 8 : 0,
          lineHeight: 16,
        }),
      );
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (bulletMatch) {
      const content = stripInlineMarkdown(bulletMatch[1] ?? "");
      const wrapped = wrapLine(content, 82);
      wrapped.forEach((w, idx) =>
        out.push({
          text: idx === 0 ? `- ${w}` : `  ${w}`,
          font: "F1",
          size: 10.5,
          x: 60,
          gapBefore: 0,
          lineHeight: 15,
        }),
      );
      continue;
    }

    const content = stripInlineMarkdown(trimmed);
    const wrapped = wrapLine(content, 88);
    wrapped.forEach((w) =>
      out.push({
        text: w,
        font: "F1",
        size: 10.5,
        x: 48,
        gapBefore: 0,
        lineHeight: 15,
      }),
    );
  }
  return out;
}

export function buildNotePdfBytes(note: {
  targetLabel: string;
  createdAt: string;
  body: string;
}): Uint8Array {
  const PAGE_W = 595;
  const PAGE_H = 842;
  const TOP_Y = 786;
  const BOTTOM_Y = 56;

  const lines = layoutMarkdownLines(note.body);
  const pages: string[][] = [];
  let cmds: string[] = [];
  let y = TOP_Y;

  const startHeader = () => {
    cmds.push("BT /F2 9 Tf 48 810 Td (ONUS AI - STUDY NOTES) Tj ET");
    const meta = `${note.targetLabel.toUpperCase()}  |  ${note.createdAt.slice(0, 10)}`;
    cmds.push(`BT /F1 8.5 Tf 48 796 Td (${escapePdfString(meta)}) Tj ET`);
    cmds.push("0.82 w 48 788 m 547 788 l S");
    y = 768;
  };

  startHeader();

  for (const line of lines) {
    y -= line.gapBefore;
    if (y < BOTTOM_Y) {
      pages.push(cmds);
      cmds = [];
      startHeader();
    }
    if (line.text) {
      cmds.push(
        `BT /${line.font} ${line.size} Tf ${line.x} ${y} Td (${escapePdfString(line.text)}) Tj ET`,
      );
    }
    y -= line.lineHeight;
  }
  pages.push(cmds);

  const totalPages = pages.length;
  const objects: string[] = [];
  const pageObjIds: number[] = [];

  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objects.push(""); // placeholder for 2 0 obj
  objects.push(
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
  );
  objects.push(
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
  );

  let nextId = 5;
  pages.forEach((pageCmds, idx) => {
    const pageId = nextId++;
    const contentId = nextId++;
    pageObjIds.push(pageId);

    const footer = `Study aid for Kenyan law students - not legal advice.   Page ${idx + 1} of ${totalPages}`;
    pageCmds.push(`BT /F1 8 Tf 48 30 Td (${escapePdfString(footer)}) Tj ET`);
    const stream = pageCmds.join("\n");

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
  });

  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${totalPages} >>\nendobj\n`;

  const chunks: string[] = ["%PDF-1.4\n"];
  const offsets: number[] = [0];
  let byteLen = chunks[0]?.length ?? 0;

  for (const obj of objects) {
    offsets.push(byteLen);
    chunks.push(obj);
    byteLen += obj.length;
  }

  const xrefOffset = byteLen;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i < offsets.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const full = chunks.join("") + xrefLines.join("") + trailer;
  const bytes = new Uint8Array(full.length);
  for (let i = 0; i < full.length; i += 1) {
    bytes[i] = full.charCodeAt(i) & 0xff;
  }
  return bytes;
}

export function downloadNoteAsPdf(note: {
  targetLabel: string;
  createdAt: string;
  body: string;
}): void {
  const bytes = buildNotePdfBytes(note);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const slug =
    toWinAnsiSafe(note.targetLabel)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "onus-study-notes";
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
