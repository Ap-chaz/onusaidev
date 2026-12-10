import { createHash, createHmac } from "node:crypto";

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
