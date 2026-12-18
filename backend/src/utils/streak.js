const DAY_MS = 86_400_000;

/**
 * Consecutive study days ending today or yesterday. Shared by revision progress and the
 * Connect leaderboards so a streak is counted the same way everywhere.
 *
 * @param {string[]} datesDesc ISO yyyy-mm-dd activity dates
 * @param {string} todayDate
 * @param {string} yesterdayDate
 */
export function computeStreakDays(datesDesc, todayDate, yesterdayDate) {
  if (!datesDesc.length) return 0;
  const set = new Set(datesDesc);
  const cursorStr = set.has(todayDate) ? todayDate : set.has(yesterdayDate) ? yesterdayDate : null;
  if (!cursorStr) return 0;
  let streak = 0;
  let cursorMs = Date.parse(`${cursorStr}T00:00:00Z`);
  while (set.has(new Date(cursorMs).toISOString().slice(0, 10))) {
    streak += 1;
    cursorMs -= DAY_MS;
  }
  return streak;
}
