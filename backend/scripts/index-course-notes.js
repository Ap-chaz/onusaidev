import "dotenv/config";
import { fileURLToPath } from "node:url";

import { createPool } from "../src/config/database.js";
import { loadEnv } from "../src/config/env.js";
import { createStorageClient } from "../src/integrations/storage.js";
import { createLecturerRepository } from "../src/repositories/lecturer.repository.js";
import { indexPdfForCorpus } from "../src/services/lecturer.service.js";
import { createLogger } from "../src/utils/logger.js";

/**
 * Index the text of published library PDFs that have no stored chunks yet, so they can serve as
 * course notes. Idempotent: materials that already have chunks are skipped.
 * Never throws for a single bad file; reports a summary.
 *
 * @param {{ pool: any, lecRepo: any, storage: any, logger: any, limit?: number, force?: boolean }} deps
 */
export async function indexMissingCourseNotes({
  pool,
  lecRepo,
  storage,
  logger,
  limit = 200,
  force = false,
}) {
  const [rows] = await pool.execute(
    `SELECT m.id, m.title, fo.storage_key, fo.original_filename
     FROM materials m
     JOIN material_versions mv ON mv.id = m.current_version_id
     JOIN file_objects fo ON fo.id = mv.file_object_id
     WHERE m.status = 'PUBLISHED' AND m.review_status = 'APPROVED' AND m.deleted_at IS NULL AND fo.quarantined = 0
       ${
         force
           ? ""
           : `AND NOT EXISTS (
                SELECT 1
                FROM lecturer_document_chunks c
                JOIN materials m2 ON m2.id = c.document_id
                JOIN material_versions mv2 ON mv2.id = m2.current_version_id
                JOIN file_objects fo2 ON fo2.id = mv2.file_object_id
                WHERE m2.status = 'PUBLISHED' AND m2.review_status = 'APPROVED' AND m2.deleted_at IS NULL
                  AND (c.document_id = m.id OR fo2.sha256 = fo.sha256)
              )`
       }
     ORDER BY m.created_at ASC
     LIMIT ${Number(limit) | 0}`,
  );
  const summary = { candidates: rows.length, indexed: 0, needsOcr: 0, missingFile: 0, failed: 0 };
  for (const r of rows) {
    try {
      const buffer = await storage.readObject(r.storage_key);
      if (!buffer) {
        summary.missingFile += 1;
        logger.warn(
          { materialId: r.id, title: r.title },
          "Course notes: file not found in storage",
        );
        continue;
      }
      const res = await indexPdfForCorpus({
        lecRepo,
        documentId: r.id,
        sourceFile: r.original_filename,
        buffer,
      });
      if (res.status === "needs_ocr") summary.needsOcr += 1;
      else summary.indexed += 1;
    } catch (err) {
      summary.failed += 1;
      logger.warn({ err, materialId: r.id }, "Course notes: indexing failed");
    }
  }
  return summary;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = loadEnv();
  const logger = createLogger(config);
  const pool = createPool(config);
  try {
    const force = process.argv.includes("--force");
    const summary = await indexMissingCourseNotes({
      pool,
      lecRepo: createLecturerRepository(pool),
      storage: createStorageClient({ config, logger }),
      logger,
      force,
    });
    logger.info(summary, "Course notes indexing finished");
    console.log(JSON.stringify(summary));
  } catch (err) {
    console.error("Course notes indexing skipped:", err?.message ?? err);
  } finally {
    await pool.end();
  }
}
