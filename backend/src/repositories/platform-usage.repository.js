import { nairobiUsageDate } from "../config/plans.js";

/**
 * Daily platform-wide AI call and cache-hit counters anchored to Africa/Nairobi.
 *
 * @param {import("mysql2/promise").Pool} pool
 */
export function createPlatformUsageRepository(pool) {
  return {
    /** @param {Date} [at] */
    async getToday(at = new Date()) {
      const usageDate = nairobiUsageDate(at);
      const [rows] = await pool.execute(
        "SELECT usage_date, external_ai_calls, cached_hits FROM platform_daily_usage WHERE usage_date = ? LIMIT 1",
        [usageDate],
      );
      const r = rows[0];
      return {
        usageDate,
        externalAiCalls: Number(r?.external_ai_calls ?? 0),
        cachedHits: Number(r?.cached_hits ?? 0),
      };
    },

    /** @param {number} [count] @param {Date} [at] */
    async incrementExternalCalls(count = 1, at = new Date()) {
      const usageDate = nairobiUsageDate(at);
      await pool.execute(
        `INSERT INTO platform_daily_usage (usage_date, external_ai_calls, cached_hits)
         VALUES (?, ?, 0)
         ON DUPLICATE KEY UPDATE external_ai_calls = external_ai_calls + VALUES(external_ai_calls)`,
        [usageDate, count],
      );
      return this.getToday(at);
    },

    /** @param {number} [count] @param {Date} [at] */
    async incrementCachedHits(count = 1, at = new Date()) {
      const usageDate = nairobiUsageDate(at);
      await pool.execute(
        `INSERT INTO platform_daily_usage (usage_date, external_ai_calls, cached_hits)
         VALUES (?, 0, ?)
         ON DUPLICATE KEY UPDATE cached_hits = cached_hits + VALUES(cached_hits)`,
        [usageDate, count],
      );
      return this.getToday(at);
    },
  };
}
