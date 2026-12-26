import "dotenv/config";

import { createHash, randomUUID } from "node:crypto";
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
    const [llbUnits] = await pool.query(
      `SELECT i.id AS institution_id, i.name AS institution_name,
              p.id AS programme_id, y.id AS year_id, s.id AS semester_id, u.id AS unit_id
       FROM institutions i
       JOIN academic_programmes p ON p.institution_id = i.id AND p.award_level = 'LLB'
       JOIN academic_years y ON y.programme_id = p.id AND y.year_number = 1
       JOIN semesters s ON s.year_id = y.id AND s.semester_number = 2
       JOIN units u ON u.semester_id = s.id AND u.code = 'LLB112'
       ORDER BY i.name ASC`,
    );

    if (llbUnits.length === 0) {
      console.log("[seed-criminal-notes] No LLB112 units found.");
      return;
    }

    let createdCount = 0;
    let indexedCount = 0;

    for (const note of CRIMINAL_NOTES) {
      const filePath = path.join(dataDir, note.filename);
      const buffer = fs.readFileSync(filePath);
      const sha256 = createHash("sha256").update(buffer).digest("hex");

      // Check if chunks already exist for this sha256
      const [[existingChunkRow]] = await pool.execute(
        `SELECT c.document_id
         FROM lecturer_document_chunks c
         JOIN materials m ON m.id = c.document_id
         JOIN material_versions mv ON mv.id = m.current_version_id
         JOIN file_objects fo ON fo.id = mv.file_object_id
         WHERE fo.sha256 = ? AND m.status = 'PUBLISHED' AND m.review_status = 'APPROVED' AND m.deleted_at IS NULL
         LIMIT 1`,
        [sha256],
      );
      let indexedDocId = existingChunkRow?.document_id ?? null;

      for (const target of llbUnits) {
        const [[existingMat]] = await pool.execute(
          `SELECT id FROM materials WHERE unit_id = ? AND title = ? AND deleted_at IS NULL LIMIT 1`,
          [target.unit_id, note.title],
        );
        if (existingMat) continue;

        const storageKey = `library/official/criminal-law/${target.institution_id.slice(0, 8)}-${sha256.slice(0, 12)}-${note.filename}`;
        await storage.putPdf({ key: storageKey, buffer, mimeType: "application/pdf" });

        const created = await materialRepo.createMaterialWithVersion({
          material: {
            title: note.title,
            description: note.description,
            institutionId: target.institution_id,
            programmeId: target.programme_id,
            yearId: target.year_id,
            semesterId: target.semester_id,
            unitId: target.unit_id,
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

        if (!indexedDocId) {
          const res = await indexPdfForCorpus({
            lecRepo,
            documentId: created.id,
            sourceFile: note.filename,
            buffer,
          });
          indexedDocId = created.id;
          indexedCount += res.chunkCount ?? 0;
        }
      }
    }

    console.log(
      `[seed-criminal-notes] LLB112 schools=${llbUnits.length}, created=${createdCount}, indexedChunks=${indexedCount}`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[seed-criminal-notes] failed:", err);
  process.exit(1);
});
