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
const DATA_DIR = path.resolve(__dirname, "../database/seeds/data/legal-research");
const SHARED_UNIT_CODE = "LLB106";

const ITEMS = [
  {
    filename: "Legal_Research_Writing_Compiled_Notes.pdf",
    category: "complete_unit_notes",
    title: "Legal Research & Writing (LPR 102) — Compiled Lecture Notes",
    description:
      "Compiled lecture notes covering philosophical foundations of research, social science research, research design, data collection methods (Oketch Owiti), legal writing & letter drafting, FIRAC method, and forms of legal reasoning.",
  },
  {
    filename: "Legal_Analysis_Research_Writing_Ch8.pdf",
    category: "supplementary_reading",
    title: "Legal Analysis, Research, and Writing — Study Guide (Chapter 8)",
    description:
      "Comprehensive guide to legal analysis, primary vs secondary sources, mandatory vs persuasive authority, IRAC, case law research, legal writing, and Olmstead v. United States case study.",
  },
  {
    filename: "OSCOLA_4th_Edition.pdf",
    category: "supplementary_reading",
    title: "OSCOLA — Oxford Standard for the Citation of Legal Authorities (4th Edition)",
    description:
      "Official University of Oxford Faculty of Law 4th Edition guide to citing primary legal sources (cases, statutes, EU/ECHR) and secondary sources (books, journals, websites) in legal writing.",
  },
  {
    filename: "OSCOLA_Concise_Guide.pdf",
    category: "supplementary_reading",
    title: "Concise Guide to Footnote Referencing (OSCOLA)",
    description:
      "Quick-reference guide to OSCOLA footnote referencing, common abbreviations, primary sources, books, journals, websites, newspaper articles, and interviews.",
  },
];

async function main() {
  const config = loadEnv();
  const pool = createPool(config, { connectionLimit: 2 });
  const storage = createStorageClient({ config, logger: console });
  const materialRepo = createMaterialRepository(pool);
  const lecRepo = createLecturerRepository(pool);

  const results = [];

  try {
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
       WHERE i.slug IN ('kenyatta-university', 'uon-parklands')
         AND u.code = ?
       ORDER BY (i.slug = 'kenyatta-university') DESC
       LIMIT 1`,
      [SHARED_UNIT_CODE],
    );

    if (units.length === 0) {
      throw new Error(`Could not find unit ${SHARED_UNIT_CODE}`);
    }

    const target = units[0];

    for (const item of ITEMS) {
      const [existing] = await pool.query(
        `SELECT id, shared_unit_code, status, review_status, indexing_status
         FROM materials
         WHERE title = ? AND deleted_at IS NULL
         LIMIT 1`,
        [item.title],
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
        results.push({
          action: "already_exists",
          id: row.id,
          title: item.title,
          indexingStatus: row.indexing_status,
        });
        continue;
      }

      const buffer = await fs.readFile(path.join(DATA_DIR, item.filename));
      const sha256 = createHash("sha256").update(buffer).digest("hex");
      const storageKey = `materials/shared/${randomUUID()}.pdf`;

      await storage.putPdf({
        key: storageKey,
        buffer,
        mimeType: "application/pdf",
      });

      const created = await materialRepo.createMaterialWithVersion({
        material: {
          title: item.title,
          description: item.description,
          institutionId: target.institution_id,
          programmeId: target.programme_id,
          yearId: target.year_id,
          semesterId: target.semester_id,
          unitId: target.unit_id,
          sharedUnitCode: SHARED_UNIT_CODE,
          category: item.category,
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
          originalFilename: item.filename,
          mimeType: "application/pdf",
          byteSize: buffer.length,
          sha256,
          scanStatus: "CLEAN",
          quarantined: false,
          scanDetail: "Seeded official shared Legal Research material",
          uploadedBy: null,
        },
      });

      const indexed = await indexPdfForCorpus({
        lecRepo,
        documentId: created.id,
        sourceFile: item.filename,
        buffer,
      });

      results.push({
        action: "created_and_indexed",
        id: created.id,
        sharedUnitCode: SHARED_UNIT_CODE,
        title: item.title,
        storageKey,
        byteSize: buffer.length,
        indexingStatus: indexed.status,
        chunkCount: indexed.chunkCount,
      });
    }

    console.log(JSON.stringify({ ok: true, count: results.length, results }, null, 2));
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
