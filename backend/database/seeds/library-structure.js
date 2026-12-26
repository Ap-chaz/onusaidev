import "dotenv/config";

import { randomUUID } from "node:crypto";

import { createPool } from "../../src/config/database.js";
import { loadEnv } from "../../src/config/env.js";

/**
 * Academic hierarchy seed for Kenyan law schools.
 * Idempotent: slugs, year numbers, semester numbers and unit codes are unique keys.
 * Uses bulk upserts so all 22+ Kenyan law schools seed in <100ms on startup.
 *
 *   npm run db:seed:library
 */

const KENYAN_LAW_SCHOOLS = [
  { name: "JKUAT Karen Campus", slug: "jkuat-karen-campus", kind: "LLB" },
  { name: "UoN Parklands", slug: "uon-parklands", kind: "LLB" },
  { name: "Strathmore Law", slug: "strathmore-law", kind: "LLB" },
  { name: "Kenyatta University", slug: "kenyatta-university", kind: "LLB" },
  { name: "Riara Law", slug: "riara-law", kind: "LLB" },
  { name: "Moi University", slug: "moi-university", kind: "LLB" },
  { name: "Kabarak Law", slug: "kabarak-law", kind: "LLB" },
  { name: "CUEA", slug: "cuea", kind: "LLB" },
  { name: "Mount Kenya University", slug: "mount-kenya-university", kind: "LLB" },
  { name: "Umma University", slug: "umma-university", kind: "LLB" },
  { name: "Africa Nazarene University", slug: "africa-nazarene-university", kind: "LLB" },
  { name: "Chuka University", slug: "chuka-university", kind: "LLB" },
  { name: "Daystar University", slug: "daystar-university", kind: "LLB" },
  { name: "Egerton University", slug: "egerton-university", kind: "LLB" },
  { name: "Kisii University", slug: "kisii-university", kind: "LLB" },
  { name: "Maseno University", slug: "maseno-university", kind: "LLB" },
  { name: "SEKU", slug: "seku", kind: "LLB" },
  { name: "Tharaka University", slug: "tharaka-university", kind: "LLB" },
  { name: "Tom Mboya University", slug: "tom-mboya-university", kind: "LLB" },
  { name: "University of Embu", slug: "university-of-emb", kind: "LLB" },
  { name: "Zetech University", slug: "zetech-university", kind: "LLB" },
  { name: "Kenya School of Law (KSL)", slug: "kenya-school-of-law", kind: "KSL" },
  { name: "Other Kenyan Law School", slug: "other-kenyan-law-school", kind: "LLB" },
];

const LLB_UNITS = [
  // Year 1 Semester 1 (keep existing JKUAT codes LLB101-LLB105 intact)
  { year: 1, semester: 1, code: "LLB103", title: "Law of Torts" },
  { year: 1, semester: 1, code: "LLB101", title: "Law of Contract" },
  { year: 1, semester: 1, code: "LLB104", title: "Social Foundations of Law" },
  { year: 1, semester: 1, code: "LLB102", title: "Constitutional Law" },
  { year: 1, semester: 1, code: "LLB105", title: "Legal Systems and Methods" },
  { year: 1, semester: 1, code: "LLB106", title: "Legal Research and Writing" },
  // Year 1 Semester 2
  { year: 1, semester: 2, code: "LLB111", title: "Law of Contract II" },
  { year: 1, semester: 2, code: "LLB112", title: "Criminal Law" },
  { year: 1, semester: 2, code: "LLB113", title: "Constitutional Law II" },
  { year: 1, semester: 2, code: "LLB114", title: "Law of Torts II" },
  { year: 1, semester: 2, code: "LLB115", title: "Legal Research and Systems" },
  // Year 2 Semester 1
  { year: 2, semester: 1, code: "LLB201", title: "Administrative Law" },
  { year: 2, semester: 1, code: "LLB202", title: "Law of Property (Land Law)" },
  { year: 2, semester: 1, code: "LLB203", title: "Commercial Law" },
  { year: 2, semester: 1, code: "LLB204", title: "Public International Law" },
  // Year 2 Semester 2
  { year: 2, semester: 2, code: "LLB211", title: "Equity and Trusts" },
  { year: 2, semester: 2, code: "LLB212", title: "Company Law" },
  { year: 2, semester: 2, code: "LLB213", title: "Family Law" },
  { year: 2, semester: 2, code: "LLB214", title: "Law of Succession" },
  // Year 3 Semester 1
  { year: 3, semester: 1, code: "LLB301", title: "Law of Evidence" },
  { year: 3, semester: 1, code: "LLB302", title: "Civil Procedure" },
  { year: 3, semester: 1, code: "LLB303", title: "Criminal Procedure" },
  { year: 3, semester: 1, code: "LLB304", title: "Jurisprudence" },
  // Year 3 Semester 2
  { year: 3, semester: 2, code: "LLB311", title: "Conveyancing" },
  { year: 3, semester: 2, code: "LLB312", title: "Labour and Employment Law" },
  { year: 3, semester: 2, code: "LLB313", title: "Tax Law" },
  { year: 3, semester: 2, code: "LLB314", title: "Intellectual Property Law" },
  // Year 4 Semester 1
  { year: 4, semester: 1, code: "LLB401", title: "Environmental Law" },
  { year: 4, semester: 1, code: "LLB402", title: "Conflict of Laws" },
  { year: 4, semester: 1, code: "LLB403", title: "Alternative Dispute Resolution" },
  { year: 4, semester: 1, code: "LLB404", title: "Legal Ethics and Professional Responsibility" },
  // Year 4 Semester 2
  { year: 4, semester: 2, code: "LLB411", title: "Banking and Insolvency Law" },
  { year: 4, semester: 2, code: "LLB412", title: "Insurance Law" },
  { year: 4, semester: 2, code: "LLB413", title: "International Trade and Investment Law" },
  { year: 4, semester: 2, code: "LLB414", title: "Research Project / Dissertation" },
];

const KSL_ATP_UNITS = [
  { year: 1, semester: 1, code: "ATP100", title: "Civil Litigation" },
  { year: 1, semester: 1, code: "ATP101", title: "Criminal Litigation" },
  { year: 1, semester: 1, code: "ATP102", title: "Probate and Administration" },
  { year: 1, semester: 1, code: "ATP103", title: "Legal Writing and Drafting" },
  { year: 1, semester: 1, code: "ATP104", title: "Trial Advocacy" },
  { year: 1, semester: 2, code: "ATP105", title: "Professional Ethics" },
  { year: 1, semester: 2, code: "ATP106", title: "Legal Practice Management" },
  { year: 1, semester: 2, code: "ATP107", title: "Conveyancing" },
  { year: 1, semester: 2, code: "ATP108", title: "Commercial Transactions" },
];

async function bulkUpsert(pool, sqlPrefix, rows, colsPerRow, sqlSuffix) {
  if (!rows.length) return;
  const placeholders = rows
    .map(() => `(${Array.from({ length: colsPerRow }, () => "?").join(", ")})`)
    .join(", ");
  const flat = rows.flat();
  await pool.execute(`${sqlPrefix} ${placeholders} ${sqlSuffix}`, flat);
}

const ALIAS_CANONICAL = new Map([
  ["kabarak university", "kabarak law"],
  ["kenya school of law", "kenya school of law (ksl)"],
  ["university of nairobi", "uon parklands"],
  ["jkuat karen", "jkuat karen campus"],
  ["south eastern kenya university (seku)", "seku"],
  ["strathmore university", "strathmore law"],
  ["strathmore law school", "strathmore law"],
  ["riara university", "riara law"],
  ["catholic university of eastern africa", "cuea"],
]);

function canonicalKey(name) {
  const lower = String(name ?? "").trim().toLowerCase();
  return ALIAS_CANONICAL.get(lower) ?? lower;
}

async function main() {
  const config = loadEnv();
  const pool = createPool(config, { connectionLimit: 1 });

  try {
    // 1. Deduplicate any pre-existing institution rows (e.g. seeded earlier with different slugs)
    const [preInsts] = await pool.query(
      `SELECT i.id, i.name, i.slug,
              (SELECT COUNT(*) FROM materials m WHERE m.institution_id = i.id) AS mat_cnt
       FROM institutions i
       ORDER BY mat_cnt DESC, i.created_at ASC`,
    );
    const canonicalSlugs = new Set(KENYAN_LAW_SCHOOLS.map((s) => s.slug));
    const keptByKey = new Map();
    const toDelete = [];
    for (const row of preInsts) {
      const key = canonicalKey(row.name);
      const existing = keptByKey.get(key);
      if (!existing) {
        keptByKey.set(key, row);
      } else {
        // Prefer the row with materials, or matching our canonical slug
        const rowBetter =
          Number(row.mat_cnt) > Number(existing.mat_cnt) ||
          (Number(row.mat_cnt) === Number(existing.mat_cnt) &&
            canonicalSlugs.has(row.slug) &&
            !canonicalSlugs.has(existing.slug));
        if (rowBetter) {
          if (Number(existing.mat_cnt) === 0) toDelete.push(existing.id);
          keptByKey.set(key, row);
        } else if (Number(row.mat_cnt) === 0) {
          toDelete.push(row.id);
        }
      }
    }
    if (toDelete.length > 0) {
      const ph = toDelete.map(() => "?").join(", ");
      await pool.execute(`DELETE FROM institutions WHERE id IN (${ph})`, toDelete);
    }

    // 2. Insert only missing Kenyan law schools (matching by canonical name OR slug)
    const missingSchools = KENYAN_LAW_SCHOOLS.filter(
      (s) => !keptByKey.has(canonicalKey(s.name)) && !preInsts.some((r) => r.slug === s.slug),
    );
    await bulkUpsert(
      pool,
      "INSERT INTO institutions (id, name, slug, country) VALUES",
      missingSchools.map((s) => [randomUUID(), s.name, s.slug, "Kenya"]),
      4,
      "ON DUPLICATE KEY UPDATE name = VALUES(name)",
    );

    const [instRows] = await pool.query("SELECT id, name, slug FROM institutions");
    const instBySlug = new Map(instRows.map((r) => [r.slug, r.id]));
    const instByKey = new Map(instRows.map((r) => [canonicalKey(r.name), r.id]));

    const progValues = [];
    for (const school of KENYAN_LAW_SCHOOLS) {
      const instId = instBySlug.get(school.slug) ?? instByKey.get(canonicalKey(school.name));
      if (!instId) continue;
      if (school.kind === "KSL") {
        progValues.push([
          randomUUID(),
          instId,
          "Advocates Training Programme (ATP)",
          "atp",
          "KSL",
        ]);
      } else {
        progValues.push([randomUUID(), instId, "Bachelor of Laws", "llb", "LLB"]);
      }
    }
    await bulkUpsert(
      pool,
      "INSERT INTO academic_programmes (id, institution_id, name, slug, award_level) VALUES",
      progValues,
      5,
      "ON DUPLICATE KEY UPDATE name = VALUES(name), award_level = VALUES(award_level)",
    );

    const [progRows] = await pool.query(
      "SELECT id, institution_id, slug, award_level FROM academic_programmes",
    );

    const yearValues = [];
    for (const prog of progRows) {
      const maxYears = prog.award_level === "KSL" ? 1 : 4;
      for (let y = 1; y <= maxYears; y += 1) {
        yearValues.push([randomUUID(), prog.id, y]);
      }
    }
    await bulkUpsert(
      pool,
      "INSERT INTO academic_years (id, programme_id, year_number) VALUES",
      yearValues,
      3,
      "ON DUPLICATE KEY UPDATE year_number = VALUES(year_number)",
    );

    const [yearRows] = await pool.query("SELECT id, programme_id, year_number FROM academic_years");
    const progById = new Map(progRows.map((p) => [p.id, p]));

    const semValues = [];
    for (const y of yearRows) {
      for (const s of [1, 2]) {
        semValues.push([randomUUID(), y.id, s]);
      }
    }
    await bulkUpsert(
      pool,
      "INSERT INTO semesters (id, year_id, semester_number) VALUES",
      semValues,
      3,
      "ON DUPLICATE KEY UPDATE semester_number = VALUES(semester_number)",
    );

    const [semRows] = await pool.query("SELECT id, year_id, semester_number FROM semesters");
    const yearById = new Map(yearRows.map((y) => [y.id, y]));

    const jkuatId = instBySlug.get("jkuat-karen-campus") ?? instByKey.get("jkuat karen campus");
    if (jkuatId) {
      await pool.execute(
        `DELETE u FROM units u
         JOIN semesters s ON s.id = u.semester_id
         JOIN academic_years y ON y.id = s.year_id
         JOIN academic_programmes p ON p.id = y.programme_id
         WHERE p.institution_id = ? AND u.code = 'LLB106'
           AND NOT EXISTS (SELECT 1 FROM materials m WHERE m.unit_id = u.id)`,
        [jkuatId],
      );
    }

    const kuId = instBySlug.get("kenyatta-university") ?? instByKey.get("kenyatta university");
    const uonId = instBySlug.get("uon-parklands") ?? instByKey.get("uon parklands");
    const sem1ByInst = new Map();
    for (const sem of semRows) {
      const yr = yearById.get(sem.year_id);
      const prog = yr ? progById.get(yr.programme_id) : null;
      if (yr && prog && Number(yr.year_number) === 1 && Number(sem.semester_number) === 1) {
        sem1ByInst.set(prog.institution_id, sem.id);
      }
    }

    // KU and UoN take Criminal Law (LLB112) and Legal Research (LLB106) at 1.1, not 1.2
    for (const instId of [kuId, uonId].filter(Boolean)) {
      const sem1Id = sem1ByInst.get(instId);
      if (sem1Id) {
        await pool.execute(
          `UPDATE units u
           JOIN semesters s ON s.id = u.semester_id
           JOIN academic_years y ON y.id = s.year_id
           JOIN academic_programmes p ON p.id = y.programme_id
           SET u.semester_id = ?
           WHERE p.institution_id = ? AND u.code = 'LLB112'
             AND NOT EXISTS (
               SELECT 1 FROM (SELECT id, semester_id, code FROM units) u2
               WHERE u2.semester_id = ? AND u2.code = 'LLB112'
             )`,
          [sem1Id, instId, sem1Id],
        );
      }
      await pool.execute(
        `DELETE u FROM units u
         JOIN semesters s ON s.id = u.semester_id
         JOIN academic_years y ON y.id = s.year_id
         JOIN academic_programmes p ON p.id = y.programme_id
         WHERE p.institution_id = ? AND u.code = 'LLB115'
           AND NOT EXISTS (SELECT 1 FROM materials m WHERE m.unit_id = u.id)`,
        [instId],
      );
    }

    const unitValues = [];
    for (const sem of semRows) {
      const yr = yearById.get(sem.year_id);
      const prog = yr ? progById.get(yr.programme_id) : null;
      if (!yr || !prog) continue;
      const isKuOrUon = (kuId && prog.institution_id === kuId) || (uonId && prog.institution_id === uonId);
      const catalog = prog.award_level === "KSL" ? KSL_ATP_UNITS : LLB_UNITS;
      for (const u of catalog) {
        if (jkuatId && prog.institution_id === jkuatId && u.code === "LLB106") continue;
        if (isKuOrUon && u.code === "LLB115") continue;
        const targetSemester = isKuOrUon && u.code === "LLB112" ? 1 : u.semester;
        if (u.year === Number(yr.year_number) && targetSemester === Number(sem.semester_number)) {
          unitValues.push([randomUUID(), sem.id, u.code, u.title]);
        }
      }
    }
    await bulkUpsert(
      pool,
      "INSERT INTO units (id, semester_id, code, title) VALUES",
      unitValues,
      4,
      "ON DUPLICATE KEY UPDATE semester_id = VALUES(semester_id), title = VALUES(title)",
    );

    console.log(
      `Seeded ${KENYAN_LAW_SCHOOLS.length} Kenyan law schools, ${progRows.length} programmes, ${yearRows.length} years, ${semRows.length} semesters, and ${unitValues.length} unit entries.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
