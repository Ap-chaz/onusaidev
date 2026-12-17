import "dotenv/config";
import { fileURLToPath } from "node:url";

import { createPool } from "../src/config/database.js";
import { loadEnv } from "../src/config/env.js";

/**
 * Put approved reviewed answers back to "draft" when they were approved by mistake
 * (for example a bulk approval). Selects by approval time window (UTC) and optionally by
 * approver. Dry-run by default: nothing changes unless `apply` is true.
 * Reviewer corrections (corrected_answer_markdown) are kept.
 *
 * @param {{ pool: any, from: string, to: string, approvedBy?: string | null, apply?: boolean }} opts
 */
export async function unapproveReviewedAnswers({
  pool,
  from,
  to,
  approvedBy = null,
  apply = false,
}) {
  const where = ["status = 'approved'", "approved_at >= ?", "approved_at < ?"];
  const params = [from, to];
  if (approvedBy) {
    where.push("approved_by = ?");
    params.push(approvedBy);
  }
  const [hours] = await pool.execute(
    `SELECT DATE_FORMAT(approved_at, '%Y-%m-%d %H:%i') AS minute, COUNT(*) AS n
     FROM reviewed_answers WHERE ${where.join(" AND ")}
     GROUP BY minute ORDER BY minute`,
    params,
  );
  const matched = hours.reduce((sum, r) => sum + Number(r.n), 0);
  const result = { apply, from, to, approvedBy, matched, byMinute: hours, reverted: 0 };
  if (apply && matched > 0) {
    const [res] = await pool.execute(
      `UPDATE reviewed_answers
       SET status = 'draft', approved_by = NULL, approved_at = NULL
       WHERE ${where.join(" AND ")}`,
      params,
    );
    result.reverted = Number(res.affectedRows ?? 0);
  }
  return result;
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const from = arg("from") ?? process.env.UNAPPROVE_FROM ?? null;
  const to = arg("to") ?? process.env.UNAPPROVE_TO ?? null;
  if (!from || !to) {
    console.error(
      'Usage: node scripts/unapprove-reviewed-answers.js --from "2026-12-16 18:00:00" --to "2026-12-16 21:00:00" [--by "Name"] [--apply]\nTimes are UTC. Without --apply this only reports what would change.',
    );
    process.exit(1);
  }
  const config = loadEnv();
  const pool = createPool(config);
  try {
    const out = await unapproveReviewedAnswers({
      pool,
      from,
      to,
      approvedBy: arg("by") ?? process.env.UNAPPROVE_BY ?? null,
      apply: process.argv.includes("--apply") || process.env.UNAPPROVE_APPLY === "true",
    });
    console.log(JSON.stringify(out, null, 2));
  } finally {
    await pool.end();
  }
}
