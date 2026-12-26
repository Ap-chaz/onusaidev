import "dotenv/config";

import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createPool } from "../src/config/database.js";
import { loadEnv } from "../src/config/env.js";
import { createStorageClient } from "../src/integrations/storage.js";
import { createLecturerRepository } from "../src/repositories/lecturer.repository.js";
import { createMaterialRepository } from "../src/repositories/material.repository.js";
import { indexPdfForCorpus } from "../src/services/lecturer.service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PDF_PATH = path.resolve(
  __dirname,
  "../database/seeds/data/criminal-law-kiage/Essentials_of_Criminal_Procedure_in_Kenya_Patrick_Kiage.pdf",
);

const TITLE = "Essentials of Criminal Procedure in Kenya (Patrick Kiage)";
const DESCRIPTION =
  "Comprehensive textbook by Patrick Kiage covering the nature of criminal proceedings, criminal courts, searches, arrests, prosecution, charges and informations, pleas, bail, the trial process, judgment and sentencing, appeals and revisions, inquests, habeas corpus, and special processes.";
const SHARED_UNIT_CODE = "LLB112";

async function main() {
  const config = loadEnv();
  const pool = createPool(config, { connectionLimit: 2 });
  const storage = createStorageClient({ config, logger: console });
  const materialRepo = createMaterialRepository(pool);
  const lecRepo = createLecturerRepository(pool);

  try {
    const [existing] = await pool.query(
      `SELECT id, shared_unit_code, status, review_status, indexing_status
       FROM materials
       WHERE title = ? AND deleted_at IS NULL
       LIMIT 1`,
      [TITLE],
    );

    if (existing.length > 0) {
      const row = existing[0];
      if (
        row.shared_unit_code !== SHARED_UNIT_CODE ||
        row.status !== "PUBLISHED" ||
        row.review_status !== "APPROVED"
      ) {
        await pool.execute(
          `UPDATE materials
           SET shared_unit_code = ?, status = 'PUBLISHED', review_status = 'APPROVED'
           WHERE id = ?`,
          [SHARED_UNIT_CODE, row.id],
        );
      }
      console.log(
        JSON.stringify({
          action: "already_exists",
          id: row.id,
          sharedUnitCode: SHARED_UNIT_CODE,
          indexingStatus: row.indexing_status,
        }),
      );
      return;
    }

    const [units] = await pool.query(
      `SELECT u.id AS unit_id,
              s.id AS semester_id,
              y.id AS year_id,
              p.id AS programme_id,
              i.id AS institution_id
       FROM units u
       JOIN semesters s ON s.id = u.semester_id
       JOIN academic_years y ON y.id = s.year_id
       JOIN academic_programmes p ON p.id = y.programme_id
       JOIN institutions i ON i.id = p.institution_id
       WHERE i.slug = 'jkuat-karen-campus'
         AND u.code = ?
       LIMIT 1`,
      [SHARED_UNIT_CODE],
    );

    if (units.length === 0) {
      throw new Error(`Could not find JKUAT Karen Campus unit ${SHARED_UNIT_CODE}`);
    }

    const target = units[0];
    const buffer = await fs.readFile(PDF_PATH);
    const sha256 = createHash("sha256").update(buffer).digest("hex");
    const storageKey = `materials/shared/${randomUUID()}.pdf`;

    await storage.putPdf({
      key: storageKey,
      buffer,
      mimeType: "application/pdf",
    });

    const created = await materialRepo.createMaterialWithVersion({
      material: {
        title: TITLE,
        description: DESCRIPTION,
        institutionId: target.institution_id,
        programmeId: target.programme_id,
        yearId: target.year_id,
        semesterId: target.semester_id,
        unitId: target.unit_id,
        sharedUnitCode: SHARED_UNIT_CODE,
        category: "complete_unit_notes",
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
        originalFilename: "Essentials_of_Criminal_Procedure_in_Kenya_Patrick_Kiage.pdf",
        mimeType: "application/pdf",
        byteSize: buffer.length,
        sha256,
        scanStatus: "CLEAN",
        quarantined: false,
        scanDetail: "Seeded official shared Criminal Law / Procedure material",
        uploadedBy: null,
      },
    });

    const indexed = await indexPdfForCorpus({
      lecRepo,
      documentId: created.id,
      sourceFile: "Essentials_of_Criminal_Procedure_in_Kenya_Patrick_Kiage.pdf",
      buffer,
    });

    console.log(
      JSON.stringify({
        action: "created_and_indexed",
        id: created.id,
        sharedUnitCode: SHARED_UNIT_CODE,
        storageKey,
        byteSize: buffer.length,
        sha256,
        indexingStatus: indexed.status,
        chunkCount: indexed.chunkCount,
      }),
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
