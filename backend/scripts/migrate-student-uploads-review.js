import "dotenv/config";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createPool } from "../src/config/database.js";
import { loadEnv } from "../src/config/env.js";

const BACKUP_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".student-uploads-review-backup.json",
);

/**
 * Find unreviewed student-uploaded materials and their chunks.
 *
 * @param {import("mysql2/promise").Pool} pool
 */
async function findTargets(pool) {
  const [materials] = await pool.execute(
    `SELECT m.id, m.title, m.status, m.review_status, m.published_at, m.uploader_role, m.indexing_status
     FROM materials m
     JOIN users u ON u.id = m.created_by
     WHERE u.role = 'STUDENT'
       AND m.reviewed_by IS NULL
       AND m.deleted_at IS NULL
       AND (m.status = 'PUBLISHED' OR m.review_status = 'APPROVED')`,
  );

  if (materials.length === 0) {
    return { materials: [], chunkCount: 0 };
  }

  const ids = materials.map((m) => m.id);
  const ph = ids.map(() => "?").join(", ");
  const [chunkRows] = await pool.execute(
    `SELECT COUNT(*) AS cnt
     FROM lecturer_document_chunks
     WHERE document_id IN (${ph}) AND status <> 'pending_review'`,
    ids,
  );

  return {
    materials,
    chunkCount: Number(chunkRows[0]?.cnt ?? 0),
  };
}

/**
 * @param {import("mysql2/promise").Pool} pool
 * @param {{ mode: "dry-run" | "apply" | "rollback" }} options
 */
export async function runStudentUploadReviewMigration(pool, { mode = "dry-run" } = {}) {
  if (mode === "dry-run") {
    const { materials, chunkCount } = await findTargets(pool);
    return {
      mode,
      materialsToUpdate: materials.length,
      chunksToExclude: chunkCount,
      sampleIds: materials.slice(0, 10).map((m) => m.id),
    };
  }

  if (mode === "apply") {
    const { materials, chunkCount } = await findTargets(pool);
    if (materials.length === 0) {
      return { mode, materialsUpdated: 0, chunksExcluded: 0 };
    }

    await writeFile(
      BACKUP_FILE,
      JSON.stringify(
        {
          savedAt: new Date().toISOString(),
          materials: materials.map((m) => ({
            id: m.id,
            status: m.status,
            reviewStatus: m.review_status,
            publishedAt: m.published_at,
            uploaderRole: m.uploader_role,
            indexingStatus: m.indexing_status,
          })),
        },
        null,
        2,
      ),
      "utf8",
    );

    const ids = materials.map((m) => m.id);
    const ph = ids.map(() => "?").join(", ");
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute(
        `UPDATE materials
         SET status = 'DRAFT',
             review_status = 'PENDING',
             uploader_role = 'STUDENT',
             published_at = NULL,
             indexing_status = 'NONE',
             indexing_error = NULL
         WHERE id IN (${ph})`,
        ids,
      );
      await conn.execute(
        `UPDATE lecturer_document_chunks
         SET status = 'pending_review'
         WHERE document_id IN (${ph}) AND status <> 'pending_review'`,
        ids,
      );
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }

    return {
      mode,
      materialsUpdated: materials.length,
      chunksExcluded: chunkCount,
      backupFile: BACKUP_FILE,
    };
  }

  if (mode === "rollback") {
    let saved = null;
    try {
      const raw = await readFile(BACKUP_FILE, "utf8");
      saved = JSON.parse(raw);
    } catch {
      saved = null;
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      if (saved?.materials?.length) {
        const ids = saved.materials.map((m) => m.id);
        const ph = ids.map(() => "?").join(", ");
        for (const m of saved.materials) {
          await conn.execute(
            `UPDATE materials
             SET status = ?,
                 review_status = ?,
                 published_at = ?,
                 uploader_role = ?,
                 indexing_status = ?
             WHERE id = ? AND reviewed_by IS NULL`,
            [
              m.status,
              m.reviewStatus,
              m.publishedAt ? new Date(m.publishedAt) : null,
              m.uploaderRole ?? "STUDENT",
              m.indexingStatus ?? "INDEXED",
              m.id,
            ],
          );
        }
        await conn.execute(
          `UPDATE lecturer_document_chunks
           SET status = 'verbatim'
           WHERE document_id IN (${ph}) AND status = 'pending_review'`,
          ids,
        );
        await conn.commit();
        return { mode, materialsRestored: saved.materials.length };
      }

      const [res] = await conn.execute(
        `UPDATE materials m
         JOIN users u ON u.id = m.created_by
         SET m.status = 'PUBLISHED',
             m.review_status = 'APPROVED',
             m.published_at = COALESCE(m.published_at, m.created_at)
         WHERE u.role = 'STUDENT'
           AND m.reviewed_by IS NULL
           AND m.review_status = 'PENDING'
           AND m.deleted_at IS NULL`,
      );
      await conn.execute(
        `UPDATE lecturer_document_chunks c
         JOIN materials m ON m.id = c.document_id
         SET c.status = 'verbatim'
         WHERE m.uploader_role = 'STUDENT' AND c.status = 'pending_review'`,
      );
      await conn.commit();
      return { mode, materialsRestored: Number(res.affectedRows ?? 0) };
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  throw new Error(`Unknown mode: ${mode}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv.includes("--rollback")
    ? "rollback"
    : process.argv.includes("--apply")
      ? "apply"
      : "dry-run";
  const config = loadEnv();
  const pool = createPool(config, { connectionLimit: 1 });
  try {
    const result = await runStudentUploadReviewMigration(pool, { mode });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await pool.end();
  }
}
