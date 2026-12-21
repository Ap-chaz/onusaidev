/**
 * Combine daily credits and non-expiring bonus credits into a single X / Y display.
 */
export function getEffectiveCreditTotals(
  dailyRemaining: number | null | undefined,
  dailyLimit: number | null | undefined,
  bonusCredits: number | null | undefined,
): { remaining: number; limit: number } {
  const dailyRem = dailyRemaining ?? 4;
  const dailyLim = dailyLimit ?? 4;
  const bonus = bonusCredits ?? 0;
  const remaining = dailyRem + bonus;
  const limit = dailyRem === 0 && bonus > 0 ? bonus : dailyLim + bonus;
  return { remaining, limit };
}
