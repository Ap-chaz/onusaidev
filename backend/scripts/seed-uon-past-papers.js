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
const DATA_DIR = path.resolve(__dirname, "../database/seeds/data/uon-past-papers");

const ITEMS = [
  {
    filename: "UoN_GPR115_Communication_Skills_Past_Papers.pdf",
    sharedUnitCode: "LLB106",
    title: "UoN Past Papers — Communication Skills for Lawyers (GPR 115, 2014–2020)",
    description:
      "University of Nairobi LLB Year 1 past exam papers for Communication Skills for Lawyers (GPR 115), covering Jan 2020, June 2019, Jan 2019, June 2018, Sept 2017, Jan 2016, Jan/Apr 2015, and Apr 2014.",
  },
  {
    filename: "UoN_GPR212_Law_of_Torts_Past_Papers.pdf",
    sharedUnitCode: "LLB103",
    title: "UoN Past Papers — Law of Torts (GPR 212, 2015–2020)",
    description:
      "University of Nairobi LLB past exam papers for Law of Torts (GPR 212), covering Jan 2020, Sept 2019, Jan 2019, June 2018, June 2017, Dec 2016, Aug 2016, May 2016, Dec 2015, and Apr 2015.",
  },
  {
    filename: "UoN_GPR109_Legal_Systems_Methods_Past_Papers.pdf",
    sharedUnitCode: "LLB105",
    title: "UoN Past Papers — Legal Systems and Legal Methods (GPR 109, 2012–2020)",
    description:
      "University of Nairobi LLB Year 1 past exam papers for Legal Systems and Legal Methods (GPR 109), covering Jan 2020, June 2019, Feb/June 2018, June 2017, Jan 2016, Jan/Apr/Aug 2015, Apr/Aug 2014, May/Aug 2013, and May/Sept 2012.",
  },
  {
    filename: "UoN_GPR112_Law_of_Contract_Past_Papers.pdf",
    sharedUnitCode: "LLB101",
    title: "UoN Past Papers — Law of Contract / Contracts I & II (GPR 112/102/108, 2013–2019)",
    description:
      "University of Nairobi LLB Year 1 past exam papers for Law of Contract (GPR 112, GPR 102, GPR 108), covering Feb 2019, Oct 2018, Feb/June 2018, June 2017, Aug 2016, and May/Aug 2013.",
  },
  {
    filename: "UoN_GPR106_Criminal_Law_Past_Papers.pdf",
    sharedUnitCode: "LLB112",
    title: "UoN Past Papers — Criminal Law / Criminal Law I (GPR 106/105, 2011–2020)",
    description:
      "University of Nairobi LLB Year 1 past exam papers for Criminal Law (GPR 106, GPR 105), covering Jan 2020, Feb/May 2019, Oct 2018, Feb/June 2018, Jan 2014, Jan/Sept 2013, Jan/Aug/Nov 2012, and Feb/Nov 2011.",
  },
  {
    filename: "UoN_GPR113_Constitutional_Law_Past_Papers.pdf",
    sharedUnitCode: "LLB102",
    title: "UoN Past Papers — Constitutional Law I & II (GPR 113/104/110, 2009–2020)",
    description:
      "University of Nairobi LLB Year 1 past exam papers for Constitutional Law (GPR 113, GPR 104, GPR 110), covering Aug 2020, Feb/May 2019, June/Aug 2016, Aug/Sept 2013, Jan/Aug/Sept 2012, Feb/Nov 2011, Feb 2010, and Feb 2009.",
  },
];

async function findCanonicalUnit(pool, code) {
  const [rows] = await pool.query(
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
     WHERE i.slug IN ('uon-parklands', 'kenyatta-university')
       AND u.code = ?
     ORDER BY (i.slug = 'uon-parklands') DESC
     LIMIT 1`,
    [code],
  );
  if (rows.length === 0) {
    throw new Error(`Could not find unit ${code} for uon-parklands or kenyatta-university`);
  }
  return rows[0];
}

async function main() {
  const config = loadEnv();
  const pool = createPool(config, { connectionLimit: 2 });
  const storage = createStorageClient({ config, logger: console });
  const materialRepo = createMaterialRepository(pool);
  const lecRepo = createLecturerRepository(pool);

  const results = [];

  try {
    for (const item of ITEMS) {
      const [existing] = await pool.query(
        `SELECT id, shared_unit_code, status, review_status, category, indexing_status
         FROM materials
         WHERE title = ? AND deleted_at IS NULL
         LIMIT 1`,
        [item.title],
      );

      if (existing.length > 0) {
        const row = existing[0];
        if (
          row.shared_unit_code !== item.sharedUnitCode ||
          row.status !== "PUBLISHED" ||
          row.review_status !== "APPROVED" ||
          row.category !== "past_exams"
        ) {
          await pool.execute(
            `UPDATE materials
             SET shared_unit_code = ?, status = 'PUBLISHED', review_status = 'APPROVED', category = 'past_exams'
             WHERE id = ?`,
            [item.sharedUnitCode, row.id],
          );
        }
        results.push({
          action: "already_exists",
          id: row.id,
          sharedUnitCode: item.sharedUnitCode,
          title: item.title,
          indexingStatus: row.indexing_status,
        });
        continue;
      }

      const target = await findCanonicalUnit(pool, item.sharedUnitCode);
      const pdfPath = path.join(DATA_DIR, item.filename);
      const buffer = await fs.readFile(pdfPath);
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
          sharedUnitCode: item.sharedUnitCode,
          category: "past_exams",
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
          scanDetail: "Seeded official shared UoN Year 1 past papers",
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
        sharedUnitCode: item.sharedUnitCode,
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
