import "dotenv/config";

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createPool } from "../src/config/database.js";
import { loadEnv } from "../src/config/env.js";
import { createStorageClient } from "../src/integrations/storage.js";
import { createLecturerRepository } from "../src/repositories/lecturer.repository.js";
import { createMaterialRepository } from "../src/repositories/material.repository.js";
import { indexPdfForCorpus } from "../src/services/lecturer.service.js";
import { createLogger } from "../src/utils/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, "..", "database", "seeds", "data", "criminal-law");

const CRIMINAL_NOTES = [
  {
    filename: "African_Criminal_Law_Series_Vol_3_Kenyan_Criminal_Law.pdf",
    title: "Kenyan Criminal Law (African Criminal Law Series Vol. 3)",
    description:
      "Comprehensive textbook by Juliet O. Amenge & Evelyne O. Asaala (2024) covering principles of criminal liability, Penal Code Cap. 63, actus reus, mens rea, defences, parties, and substantive offences in Kenya.",
    category: "complete_unit_notes",
  },
  {
    filename: "CRIMINAL_LAW_1_LEMUEL_ABISHUA.pdf",
    title: "Criminal Law I & II — Complete Lecture Notes (Lemuel Abishua)",
    description:
      "Detailed Kenyan LLB lecture notes covering legality, actus reus, causation, mens rea, general defences, inchoate offences, homicide, sexual offences, and property offences with Kenyan case law.",
    category: "complete_unit_notes",
  },
];

async function main() {
  const config = loadEnv();
  const logger = createLogger(config);
  const pool = createPool(config, { connectionLimit: 2 });
  const storage = createStorageClient({ config, logger });
  const materialRepo = createMaterialRepository(pool);
  const lecRepo = createLecturerRepository(pool);

  try {
    const [[anchorUnit]] = await pool.query(
      `SELECT i.id AS institution_id, p.id AS programme_id, y.id AS year_id, s.id AS semester_id, u.id AS unit_id
       FROM institutions i
       JOIN academic_programmes p ON p.institution_id = i.id AND p.award_level = 'LLB'
       JOIN academic_years y ON y.programme_id = p.id AND y.year_number = 1
       JOIN semesters s ON s.year_id = y.id AND s.semester_number = 2
       JOIN units u ON u.semester_id = s.id AND u.code = 'LLB112'
       ORDER BY (i.slug = 'uon-parklands') DESC, i.name ASC
       LIMIT 1`,
    );

    if (!anchorUnit) {
      console.log("[seed-criminal-notes] No LLB112 unit found.");
      return;
    }

    let keptCount = 0;
    let deletedDuplicates = 0;
    let deletedObjects = 0;
    let createdCount = 0;
    let indexedChunks = 0;

    for (const note of CRIMINAL_NOTES) {
      // Find all existing materials with this title (including any previously duplicated per-school rows)
      const [existingRows] = await pool.execute(
        `SELECT m.id, mv.file_object_id, fo.storage_key,
                (SELECT COUNT(*) FROM lecturer_document_chunks c WHERE c.document_id = m.id) AS chunk_cnt
         FROM materials m
         LEFT JOIN material_versions mv ON mv.id = m.current_version_id
         LEFT JOIN file_objects fo ON fo.id = mv.file_object_id
         WHERE m.title = ? AND m.deleted_at IS NULL
         ORDER BY chunk_cnt DESC, m.created_at ASC`,
        [note.title],
      );

      if (existingRows.length > 0) {
        const keeper = existingRows[0];
        await pool.execute(
          `UPDATE materials SET shared_unit_code = 'LLB112' WHERE id = ?`,
          [keeper.id],
        );
        keptCount += 1;

        for (const dup of existingRows.slice(1)) {
          await pool.execute(`DELETE FROM materials WHERE id = ?`, [dup.id]);
          deletedDuplicates += 1;
          if (dup.file_object_id && dup.file_object_id !== keeper.file_object_id) {
            await pool.execute(`DELETE FROM file_objects WHERE id = ?`, [dup.file_object_id]);
          }
          if (dup.storage_key && dup.storage_key !== keeper.storage_key) {
            try {
              await storage.deleteObject(dup.storage_key);
              deletedObjects += 1;
            } catch (err) {
              logger.warn({ err, key: dup.storage_key }, "Failed to delete duplicate R2 object");
            }
          }
        }
        continue;
      }

      // Fresh creation: upload once, create 1 shared material row
      const filePath = path.join(dataDir, note.filename);
      const buffer = fs.readFileSync(filePath);
      const sha256 = createHash("sha256").update(buffer).digest("hex");
      const storageKey = `library/official/criminal-law/${sha256.slice(0, 16)}-${note.filename}`;
      await storage.putPdf({ key: storageKey, buffer, mimeType: "application/pdf" });

      const created = await materialRepo.createMaterialWithVersion({
        material: {
          title: note.title,
          description: note.description,
          institutionId: anchorUnit.institution_id,
          programmeId: anchorUnit.programme_id,
          yearId: anchorUnit.year_id,
          semesterId: anchorUnit.semester_id,
          unitId: anchorUnit.unit_id,
          sharedUnitCode: "LLB112",
          category: note.category,
          accessLevel: "FREE",
          status: "PUBLISHED",
          reviewStatus: "APPROVED",
          uploaderRole: "ADMIN",
          indexingStatus: "INDEXED",
          lectureDate: null,
          createdBy: null,
          publishedAt: new Date(),
        },
        fileObject: {
          storageKey,
          originalFilename: note.filename,
          mimeType: "application/pdf",
          byteSize: buffer.length,
          sha256,
          scanStatus: "CLEAN",
          quarantined: false,
          scanDetail: "Seeded official Criminal Law material",
          uploadedBy: null,
        },
      });
      createdCount += 1;

      const res = await indexPdfForCorpus({
        lecRepo,
        documentId: created.id,
        sourceFile: note.filename,
        buffer,
      });
      indexedChunks += res.chunkCount ?? 0;
    }

    console.log(
      `[seed-criminal-notes] kept=${keptCount}, created=${createdCount}, deletedDuplicates=${deletedDuplicates}, deletedObjects=${deletedObjects}, indexedChunks=${indexedChunks}`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[seed-criminal-notes] failed:", err);
  process.exit(1);
});
