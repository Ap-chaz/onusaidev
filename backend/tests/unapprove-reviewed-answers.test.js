import { describe, expect, it } from "vitest";

import { unapproveReviewedAnswers } from "../scripts/unapprove-reviewed-answers.js";

function stubPool() {
  const calls = [];
  return {
    calls,
    execute: async (sql, params) => {
      calls.push({ sql, params });
      if (/^\s*SELECT/i.test(sql)) return [[{ minute: "2026-12-16 21:14", n: 72 }]];
      return [{ affectedRows: 72 }];
    },
  };
}

describe("unapproveReviewedAnswers", () => {
  it("is a dry run by default and changes nothing", async () => {
    const pool = stubPool();
    const out = await unapproveReviewedAnswers({ pool, from: "a", to: "b" });
    expect(out).toMatchObject({ apply: false, matched: 72, reverted: 0 });
    expect(pool.calls.some((c) => /UPDATE/i.test(c.sql))).toBe(false);
  });

  it("reverts to draft only when apply is set, and keeps corrections", async () => {
    const pool = stubPool();
    const out = await unapproveReviewedAnswers({ pool, from: "a", to: "b", apply: true });
    expect(out.reverted).toBe(72);
    const update = pool.calls.find((c) => /UPDATE/i.test(c.sql));
    expect(update.sql).toMatch(/status = 'draft'/);
    expect(update.sql).not.toMatch(/corrected_answer_markdown/);
    expect(update.sql).toMatch(/status = 'approved'/);
  });
});
