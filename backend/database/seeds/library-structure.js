import "dotenv/config";

import { randomUUID } from "node:crypto";

import { createPool } from "../../src/config/database.js";
import { loadEnv } from "../../src/config/env.js";

/**
 * Development seed for the academic hierarchy only.
 * Idempotent: slugs, year numbers, semester numbers and unit codes are unique keys.
 * It never touches real study data and does not create users.
 *
 *   npm run db:seed:library
 */
const PROGRAMME = { name: "Bachelor of Laws", slug: "llb", awardLevel: "LLB" };
const UNITS = [
  { year: 1, semester: 1, code: "LLB103", title: "Law of Torts" },
  { year: 1, semester: 1, code: "LLB101", title: "Law of Contract" },
  { year: 1, semester: 1, code: "LLB104", title: "Social Foundations of Law" },
  { year: 1, semester: 1, code: "LLB102", title: "Constitutional Law" },
  { year: 1, semester: 1, code: "LLB105", title: "Legal Systems and Methods" },
];

async function main() {
  const config = loadEnv();
  const pool = createPool(config, { connectionLimit: 1 });

  try {
    const institutionId = randomUUID();
    await pool.execute(
      `INSERT INTO institutions (id, name, slug, country) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [institutionId, "JKUAT Karen Campus", "jkuat-karen-campus", "Kenya"],
    );
    const [institutions] = await pool.execute(
      "SELECT id FROM institutions WHERE slug = ? LIMIT 1",
      ["jkuat-karen-campus"],
    );
    const schoolId = institutions[0].id;

    await pool.execute(
      `INSERT INTO academic_programmes (id, institution_id, name, slug, award_level)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [randomUUID(), schoolId, PROGRAMME.name, PROGRAMME.slug, PROGRAMME.awardLevel],
    );
    const [programmes] = await pool.execute(
      "SELECT id FROM academic_programmes WHERE institution_id = ? AND slug = ? LIMIT 1",
      [schoolId, PROGRAMME.slug],
    );
    const programmeId = programmes[0].id;

    for (const yearNumber of [1, 2]) {
      await pool.execute(
        `INSERT INTO academic_years (id, programme_id, year_number) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE year_number = VALUES(year_number)`,
        [randomUUID(), programmeId, yearNumber],
      );
      const [years] = await pool.execute(
        "SELECT id FROM academic_years WHERE programme_id = ? AND year_number = ? LIMIT 1",
        [programmeId, yearNumber],
      );
      const yearId = years[0].id;

      for (const semesterNumber of [1, 2]) {
        await pool.execute(
          `INSERT INTO semesters (id, year_id, semester_number) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE semester_number = VALUES(semester_number)`,
          [randomUUID(), yearId, semesterNumber],
        );
        const [semesters] = await pool.execute(
          "SELECT id FROM semesters WHERE year_id = ? AND semester_number = ? LIMIT 1",
          [yearId, semesterNumber],
        );
        const semesterId = semesters[0].id;

        for (const unit of UNITS.filter(
          (candidate) => candidate.year === yearNumber && candidate.semester === semesterNumber,
        )) {
          await pool.execute(
            `INSERT INTO units (id, semester_id, code, title) VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE semester_id = VALUES(semester_id), title = VALUES(title)`,
            [randomUUID(), semesterId, unit.code, unit.title],
          );
        }
      }
    }

    console.log("Seeded institution, LLB programme, years 1-2, semesters 1-2 and 5 LLB 1.1 units.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
