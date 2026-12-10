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

/**
 * Remove a temporary staged upload file if it exists.
 *
 * @param {string | undefined} filePath
 */
export async function cleanupUploadedFile(filePath) {
  if (!filePath) return;
  await rm(filePath, { force: true }).catch(() => undefined);
}
