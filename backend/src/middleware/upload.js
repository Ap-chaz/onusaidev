import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";

import multer from "multer";

import { badRequest } from "../utils/app-error.js";

/**
 * Configure temporary multipart PDF staging into `config.uploadTempDir` (`backend/uploads/`).
 * Temporary files are always deleted by `cleanupUploadedFile` in a `finally` block.
 *
 * @param {import("../config/env.js").AppConfig} config
 */
export function createPdfUploadMiddleware(config) {
  mkdirSync(config.uploadTempDir, { recursive: true });

  const storage = multer.diskStorage({
    destination(_req, _file, callback) {
      mkdirSync(config.uploadTempDir, { recursive: true });
      callback(null, config.uploadTempDir);
    },
    filename(_req, _file, callback) {
      callback(null, `${randomUUID()}.part`);
    },
  });

  const upload = multer({
    storage,
    limits: {
      fileSize: config.maxPdfBytes,
      files: 1,
      fields: 20,
      fieldSize: 32 * 1024,
    },
    fileFilter(_req, file, callback) {
      const ext = path.extname(file.originalname || "").toLowerCase();
      if (ext !== ".pdf") {
        callback(badRequest("Only PDF files are accepted (.pdf)."));
        return;
      }
      if (file.mimetype && file.mimetype !== "application/pdf") {
        callback(badRequest("Only PDF documents (application/pdf) are accepted."));
        return;
      }
      callback(null, true);
    },
  });

  const single = upload.single("file");

  /** @type {import("express").RequestHandler} */
  return (req, res, next) => {
    single(req, res, (error) => {
      if (!error) {
        next();
        return;
      }
      if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
          const mb = Math.round(config.maxPdfBytes / (1024 * 1024));
          next(badRequest(`This PDF exceeds the ${mb} MB upload limit.`));
          return;
        }
        next(badRequest("Invalid file upload request."));
        return;
      }
      next(error);
    });
  };
}

const ALLOWED_TUTOR_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_TUTOR_EXT = new Set([".pdf", ".jpg", ".jpeg", ".png", ".webp"]);

/**
 * Optional multipart/form-data upload middleware for Tutor Chat attachments
 * (1 PDF or image up to 5 MB). Passes JSON requests straight through untouched.
 */
export function createTutorAttachmentMiddleware(maxBytes = 5 * 1024 * 1024) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxBytes,
      files: 1,
      fields: 10,
      fieldSize: 32 * 1024,
    },
    fileFilter(_req, file, callback) {
      const ext = path.extname(file.originalname || "").toLowerCase();
      const mime = String(file.mimetype || "").toLowerCase();
      const validPdf = ext === ".pdf" && (!mime || mime === "application/pdf");
      const validImg =
        ALLOWED_TUTOR_IMAGE_MIME.has(mime) ||
        ([".jpg", ".jpeg", ".png", ".webp"].includes(ext) && (!mime || mime.startsWith("image/")));
      if (!ALLOWED_TUTOR_EXT.has(ext) && !ALLOWED_TUTOR_IMAGE_MIME.has(mime) && mime !== "application/pdf") {
        callback(badRequest("Only PDF, JPG, PNG, or WebP files are accepted."));
        return;
      }
      if (!validPdf && !validImg) {
        callback(badRequest("Only PDF, JPG, PNG, or WebP files are accepted."));
        return;
      }
      callback(null, true);
    },
  });

  const single = upload.single("file");

  /** @type {import("express").RequestHandler} */
  return (req, res, next) => {
    if (!req.is("multipart/form-data")) {
      next();
      return;
    }
    single(req, res, (error) => {
      if (!error) {
        next();
        return;
      }
      if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
          next(badRequest("Attachment exceeds the 5 MB upload limit."));
          return;
        }
        next(badRequest("Invalid attachment upload."));
        return;
      }
      next(error);
    });
  };
}

/**
 * Remove a temporary staged upload file if it exists.
 *
 * @param {string | undefined} filePath
 */
export async function cleanupUploadedFile(filePath) {
  if (!filePath) return;
  await rm(filePath, { force: true }).catch(() => undefined);
}
