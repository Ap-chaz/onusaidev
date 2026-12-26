import "dotenv/config";

import { createPool } from "../src/config/database.js";
import { loadEnv } from "../src/config/env.js";

/**
 * Shares JKUAT Karen Campus published materials across all LLB schools via `shared_unit_code`,
 * EXCEPT Constitutional Law notes (LLB102/LLB113) and daily lecture notes (`daily_lecture_notes`).
 * Zero file or row duplication — reuses existing R2 objects and material rows.
 */
async function main() {
  const pool = createPool(loadEnv(), { connectionLimit: 1 });
  try {
    const [candidates] = await pool.query(
      `SELECT m.id, m.title, m.category, m.shared_unit_code, u.code AS unit_code, u.title AS unit_title
       FROM materials m
       JOIN institutions i ON i.id = m.institution_id
       JOIN units u ON u.id = m.unit_id
       WHERE i.slug = 'jkuat-karen-campus'
         AND m.status = 'PUBLISHED'
         AND m.review_status = 'APPROVED'
         AND m.deleted_at IS NULL`,
    );

    const shared = [];
    const excluded = [];

    for (const row of candidates) {
      const isConstitutional =
        row.unit_code === "LLB102" ||
        row.unit_code === "LLB113" ||
        /constitutional/i.test(row.unit_title ?? "");
      const isDailyLecture = row.category === "daily_lecture_notes";

      if (isConstitutional || isDailyLecture) {
        if (row.shared_unit_code) {
          await pool.execute(`UPDATE materials SET shared_unit_code = NULL WHERE id = ?`, [row.id]);
        }
        excluded.push({
          title: row.title,
          unitCode: row.unit_code,
          category: row.category,
          reason: isConstitutional ? "constitutional" : "daily_lecture_notes",
        });
        continue;
      }

      if (row.shared_unit_code !== row.unit_code) {
        await pool.execute(`UPDATE materials SET shared_unit_code = ? WHERE id = ?`, [
          row.unit_code,
          row.id,
        ]);
      }
      shared.push({
        id: row.id,
        title: row.title,
        unitCode: row.unit_code,
        category: row.category,
      });
    }

    console.log(
      JSON.stringify(
        {
          totalJkuat: candidates.length,
          sharedCount: shared.length,
          excludedCount: excluded.length,
          shared,
          excluded,
        },
        null,
        2,
      ),
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[share-jkuat-notes] failed:", err);
  process.exit(1);
});
