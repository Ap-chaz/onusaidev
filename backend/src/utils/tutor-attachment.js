import { badRequest } from "./app-error.js";
import { containsEicarSignature, extractPdfPagesAsync, inspectPdfBuffer } from "./pdf.js";

const IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * Extract text from an uploaded PDF or encode an uploaded image as a data URL
 * for multimodal analysis in Tutor Chat.
 *
 * @param {Express.Multer.File | null | undefined} file
 * @returns {Promise<
 *   | { kind: "pdf"; filename: string; text: string; pageCount: number }
 *   | { kind: "image"; filename: string; mimeType: string; dataUrl: string }
 *   | null
 * >}
 */
export async function parseTutorAttachment(file) {
  if (!file || !Buffer.isBuffer(file.buffer)) return null;

  if (containsEicarSignature(file.buffer)) {
    throw badRequest("Uploaded file failed security screening.");
  }

  const filename = String(file.originalname || "attachment").slice(0, 120);
  const mime = String(file.mimetype || "").toLowerCase();
  const isPdf = mime === "application/pdf" || filename.toLowerCase().endsWith(".pdf");

  if (isPdf) {
    const check = inspectPdfBuffer(file.buffer);
    if (!check.valid) {
      throw badRequest(check.reason ?? "Invalid PDF document.");
    }
    const pages = await extractPdfPagesAsync(file.buffer);
    const maxPages = Math.min(pages.length, 12);
    const combined = pages
      .slice(0, maxPages)
      .map((p) => (p.text ? `[Page ${p.pageNumber}]\n${p.text}` : ""))
      .filter(Boolean)
      .join("\n\n")
      .trim();

    if (combined.length < 60) {
      throw badRequest(
        "This PDF appears to be scanned/image-only with no selectable text. Please upload a clear photo or screenshot of the page instead.",
      );
    }

    return {
      kind: "pdf",
      filename,
      text: combined.slice(0, 6500),
      pageCount: pages.length,
    };
  }

  const resolvedMime = IMAGE_MIME_TYPES.has(mime)
    ? mime
    : filename.toLowerCase().endsWith(".png")
      ? "image/png"
      : filename.toLowerCase().endsWith(".webp")
        ? "image/webp"
        : "image/jpeg";

  return {
    kind: "image",
    filename,
    mimeType: resolvedMime,
    dataUrl: `data:${resolvedMime};base64,${file.buffer.toString("base64")}`,
  };
}
