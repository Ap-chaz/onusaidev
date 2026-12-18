import { createHash, createHmac } from "node:crypto";
import { inflateSync } from "node:zlib";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

import { safeEqual } from "./crypto.js";

const EICAR_SIGNATURE = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

/**
 * Compute SHA-256 digest of a file Buffer.
 *
 * @param {Buffer} buffer
 * @returns {string}
 */
export function sha256Buffer(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

/**
 * Inspect uploaded bytes to confirm the file is a real PDF rather than a renamed executable or HTML.
 *
 * @param {Buffer} buffer
 * @returns {{ valid: boolean, reason?: string }}
 */
export function inspectPdfBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { valid: false, reason: "Uploaded file is empty." };
  }
  const head = buffer.subarray(0, Math.min(1024, buffer.length)).toString("latin1").trimStart();
  if (!head.startsWith("%PDF-")) {
    return { valid: false, reason: "File signature is not a valid PDF document." };
  }
  const tailStart = Math.max(0, buffer.length - 65_536);
  const tail = buffer.subarray(tailStart).toString("latin1");
  if (!tail.includes("%%EOF")) {
    return { valid: false, reason: "PDF document is truncated or malformed." };
  }
  return { valid: true };
}

/**
 * Detect standard EICAR test virus payloads (used in automated malware rejection tests).
 *
 * @param {Buffer} buffer
 * @returns {boolean}
 */
export function containsEicarSignature(buffer) {
  return buffer.includes(EICAR_SIGNATURE);
}

/**
 * Strip path separators and unsafe header characters from original filenames.
 *
 * @param {string} filename
 * @returns {string}
 */
export function sanitizePdfFilename(filename) {
  const base = String(filename || "document.pdf")
    .split(/[/\\]/)
    .pop()
    .replace(/[\r\n"]/g, "")
    .trim();
  if (!base) return "document.pdf";
  return /\.pdf$/i.test(base) ? base.slice(0, 200) : `${base.slice(0, 195)}.pdf`;
}

const STREAM_MAX_CONSECUTIVE_OPS = 200_000;

/** Decode a PDF literal string token, for example `(Hello\\(world\\))`. */
function decodePdfString(token) {
  const body = token.slice(1, -1);
  let out = "";
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = body[i + 1];
    if (next === undefined) break;
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "\n") {
      // Line continuation.
    } else if (/[0-7]/.test(next)) {
      let oct = next;
      while (oct.length < 3 && /[0-7]/.test(body[i + 1 + oct.length] ?? "")) {
        oct += body[i + 1 + oct.length];
      }
      out += String.fromCharCode(parseInt(oct, 8));
      i += oct.length - 1;
    } else {
      out += next;
    }
    i += 1;
  }
  return out;
}

/** Decode a PDF hex string token, for example `<48656C6C6F>`. */
function decodePdfHex(token) {
  const hex = token.slice(1, -1).replace(/[^0-9A-Fa-f]/g, "");
  let out = "";
  for (let i = 0; i < hex.length; i += 2) {
    out += String.fromCharCode(parseInt(hex.slice(i, i + 2).padEnd(2, "0"), 16));
  }
  return out;
}

/** Extract readable text from one PDF content stream. */
function extractTextFromContent(content) {
  const lines = [];
  let line = "";
  const flushLine = () => {
    const clean = line.replace(/[ \t\u00a0]+/g, " ").trim();
    if (clean) lines.push(clean);
    line = "";
  };
  const blocks = content.match(/BT([\s\S]*?)ET/g) ?? [];
  const tokenRe =
    /(\((?:\\[\s\S]|[^\\()])*\)|<[0-9A-Fa-f\s]*>)\s*(Tj|'|")|(\[(?:\\.|[^\]\\])*\])\s*TJ|(T\*|Td|TD)/g;
  for (const block of blocks) {
    tokenRe.lastIndex = 0;
    let match;
    while ((match = tokenRe.exec(block)) !== null) {
      if (match[1]) {
        const str = match[1].startsWith("<") ? decodePdfHex(match[1]) : decodePdfString(match[1]);
        line += str;
        if (match[2] === "'" || match[2] === '"') flushLine();
      } else if (match[3]) {
        const parts = match[3].match(/\((?:\\[\s\S]|[^\\()])*\)|<[0-9A-Fa-f\s]*>/g) ?? [];
        for (const part of parts) {
          line += part.startsWith("<") ? decodePdfHex(part) : decodePdfString(part);
        }
      } else if (match[4]) {
        flushLine();
      }
    }
    flushLine();
  }
  return lines.join("\n");
}

/** Decode one PDF stream body into a latin1 string. */
function decodeStreamBody(header, raw) {
  if (/\/FlateDecode/.test(header)) {
    try {
      return inflateSync(Buffer.from(raw, "latin1")).toString("latin1");
    } catch {
      return "";
    }
  }
  return raw;
}

/**
 * Extract text from a PDF buffer, page by page. Works on uncompressed and FlateDecode
 * content streams. Scanned PDFs return pages with empty text.
 *
 * @param {Buffer} buffer
 * @returns {{ pageNumber: number, text: string }[]}
 */
export function extractPdfPages(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return [];
  const raw = buffer.toString("latin1");
  const objects = new Map();
  const objRe = /(\d+)\s+0\s+obj\b([\s\S]*?)endobj/g;
  let m;
  while ((m = objRe.exec(raw)) !== null) {
    objects.set(Number(m[1]), m[2]);
  }
  const streamOf = (objNum) => {
    const body = objects.get(objNum);
    if (!body) return "";
    const streamMatch = /stream\r?\n([\s\S]*?)\r?\n?endstream/.exec(body);
    if (!streamMatch) return "";
    const header = body.slice(0, streamMatch.index);
    return decodeStreamBody(header, streamMatch[1]);
  };

  const pages = [];
  for (const [num, body] of objects) {
    if (!/\/Type\s*\/Page\b/.test(body) || /\/Type\s*\/Pages\b/.test(body)) continue;
    const contentsMatch = /\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(body);
    const contentNums = contentsMatch
      ? [...contentsMatch[1].matchAll(/(\d+)\s+\d+\s+R/g)].map((x) => Number(x[1]))
      : [];
    const text = contentNums
      .map((n) => extractTextFromContent(streamOf(n)))
      .filter(Boolean)
      .join("\n");
    pages.push({ objectNumber: num, text });
  }
  pages.sort((a, b) => a.objectNumber - b.objectNumber);
  if (pages.length > 0) {
    return pages.map((p, i) => ({ pageNumber: i + 1, text: p.text }));
  }

  // Fallback: no page tree found, decode every stream that looks like a content stream.
  const fallback = [];
  for (const [num] of objects) {
    const decoded = streamOf(num);
    if (/\bBT\b/.test(decoded) && /(Tj|TJ)/.test(decoded)) {
      fallback.push({ objectNumber: num, text: extractTextFromContent(decoded) });
    }
  }
  fallback.sort((a, b) => a.objectNumber - b.objectNumber);
  return fallback
    .filter((p) => p.text.trim())
    .map((p, i) => ({ pageNumber: i + 1, text: p.text }));
}

function sanitizeExtractedPageText(text) {
  // Strip C0 control chars except \t, \n, \r (and replace \x00-\x1f noise from broken CMaps)
  const cleaned = String(text ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  // Reject pages that are mostly replacement chars or non-printable junk
  if (!cleaned) return "";
  const printable = cleaned.replace(/[\s\ufffd]/g, "");
  if (printable.length < 3) return "";
  return cleaned;
}

/**
 * Extract readable page text from a PDF buffer using PDF.js (handles ToUnicode CMaps,
 * Type0/CIDFonts, and compressed object streams). Falls back to the lightweight parser
 * for minimal synthetic PDFs used in unit tests.
 *
 * @param {Buffer} buffer
 * @returns {Promise<{ pageNumber: number, text: string }[]>}
 */
export async function extractPdfPagesAsync(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return [];
  let doc = null;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buffer),
      verbosity: 0,
      disableFontFace: true,
      useSystemFonts: false,
    }).promise;
    const pages = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const tc = await page.getTextContent();
      let buf = "";
      for (const item of tc.items) {
        if (item && typeof item.str === "string") {
          buf += item.str;
          buf += item.hasEOL ? "\n" : " ";
        }
      }
      const text = sanitizeExtractedPageText(buf);
      if (text) pages.push({ pageNumber, text });
    }
    if (pages.length > 0) return pages;
  } catch {
    // Fall back to lightweight parser below (e.g. minimal synthetic PDFs without XRef).
  } finally {
    if (doc) {
      try {
        await doc.destroy();
      } catch {
        // Ignore cleanup errors.
      }
    }
  }
  return extractPdfPages(buffer)
    .map((p) => ({ pageNumber: p.pageNumber, text: sanitizeExtractedPageText(p.text) }))
    .filter((p) => p.text);
}

/**
 * Split PDF page text into verbatim chunks of about 800 to 1,200 characters on
 * paragraph boundaries. Long paragraphs are split on sentence, then word boundaries.
 *
 * @param {{ pageNumber: number, text: string }[]} pages
 * @param {{ minChars?: number, maxChars?: number }} [options]
 * @returns {{ pageNumber: number, chunkOrder: number, content: string }[]}
 */
export function chunkPdfPages(pages, { minChars = 800, maxChars = 1200 } = {}) {
  const chunks = [];
  let order = 0;

  const splitLong = (text) => {
    const pieces = [];
    let start = 0;
    while (start < text.length) {
      let end = Math.min(start + maxChars, text.length);
      if (end < text.length) {
        const window = text.slice(start, end);
        const floor = Math.max(1, Math.floor(maxChars / 2));
        const sentence = Math.max(window.lastIndexOf(". "), window.lastIndexOf("? "), window.lastIndexOf("! "));
        if (sentence >= floor) end = start + sentence + 1;
        else {
          const space = window.lastIndexOf(" ");
          if (space >= floor) end = start + space;
        }
      }
      const piece = text.slice(start, end).trim();
      if (piece) pieces.push(piece);
      start = end;
      while (start < text.length && /\s/.test(text[start])) start += 1;
      if (start >= text.length) break;
      if (end === start) start += 1;
    }
    return pieces;
  };

  for (const page of pages) {
    const text = String(page.text ?? "").replace(/\r\n?/g, "\n");
    if (!text.trim()) continue;
    const parts = text.split(/(\n\s*\n+)/);
    let paragraphs = [];
    for (let i = 0; i < parts.length; i += 2) {
      const para = parts[i];
      const sep = parts[i + 1] ?? "\n\n";
      if (!para.trim()) continue;
      if (para.trim().length > maxChars) {
        for (const piece of splitLong(para)) paragraphs.push({ text: piece, sep: "\n\n" });
      } else {
        paragraphs.push({ text: para.trim(), sep });
      }
    }
    if (paragraphs.length === 1 && text.includes("\n")) {
      paragraphs = text
        .split(/\n+/)
        .filter((p) => p.trim())
        .map((p) => ({ text: p.trim(), sep: "\n" }));
    }

    let current = "";
    const flush = () => {
      const content = current.trim();
      if (content) chunks.push({ pageNumber: page.pageNumber, chunkOrder: order++, content });
      current = "";
    };
    for (const para of paragraphs) {
      const addition = current ? `${para.sep}${para.text}` : para.text;
      if (current.trim() && current.length + addition.length > maxChars) {
        flush();
        if (para.text.length > maxChars) {
          for (const piece of splitLong(para.text)) {
            if (current && current.length + piece.length > maxChars) flush();
            current = current ? `${current}\n\n${piece}` : piece;
          }
          continue;
        }
        current = para.text;
      } else {
        current += addition;
      }
      if (current.length >= maxChars) flush();
    }
    flush();
  }
  return chunks;
}

/**
 * @param {string} secret
 * @returns {Buffer}
 */
function signingKey(secret) {
  return createHash("sha256").update(`onus-library-signed-url:${secret}`, "utf8").digest();
}

/**
 * Sign a short-lived local storage download/preview token.
 *
 * @param {{ key: string, filename: string, disposition: "inline" | "attachment", exp: number }} payload
 * @param {string} secret
 * @returns {string}
 */
export function signStorageToken(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", signingKey(secret)).update(body, "utf8").digest("base64url");
  return `${body}.${sig}`;
}

/**
 * Verify and decode a short-lived local storage token.
 *
 * @param {string} token
 * @param {string} secret
 * @param {number} [nowMs]
 * @returns {{ key: string, filename: string, disposition: "inline" | "attachment", exp: number } | null}
 */
export function verifyStorageToken(token, secret, nowMs = Date.now()) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expected = createHmac("sha256", signingKey(secret)).update(body, "utf8").digest("base64url");
  if (!safeEqual(sig, expected)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (
      !decoded ||
      typeof decoded.key !== "string" ||
      typeof decoded.filename !== "string" ||
      (decoded.disposition !== "inline" && decoded.disposition !== "attachment") ||
      typeof decoded.exp !== "number"
    ) {
      return null;
    }
    if (decoded.exp <= nowMs) return null;
    return decoded;
  } catch {
    return null;
  }
}
