/**
 * SM-2 spaced repetition (SuperMemo-2, with Anki-style learning step for "again").
 * Pure functions so scheduling is easy to test.
 */
export const DAY_MS = 86_400_000;
export const MIN_EASE = 1.3;
export const DEFAULT_EASE = 2.5;
export const LEARNING_STEP_MS = 10 * 60_000;

/** Map the four UI ratings to SM-2 quality grades (0-5). */
export const QUALITY = Object.freeze({ again: 1, hard: 3, good: 4, easy: 5 });

/**
 * @param {{ repetitions?: number, intervalDays?: number, easeFactor?: number, lapses?: number }} card
 * @param {"again"|"hard"|"good"|"easy"} rating
 * @param {Date} now
 * @returns {{ repetitions: number, intervalDays: number, easeFactor: number, lapses: number, dueAt: Date }}
 */
export function scheduleSm2(card, rating, now) {
  const q = QUALITY[rating];
  if (q === undefined) throw new Error(`Unknown rating: ${rating}`);
  const reps = card.repetitions ?? 0;
  const prevInterval = card.intervalDays ?? 0;
  let ease = card.easeFactor ?? DEFAULT_EASE;
  const lapses = card.lapses ?? 0;

  if (q < 3) {
    // Lapse: back to the start, small ease penalty, retry in 10 minutes.
    return {
      repetitions: 0,
      intervalDays: 0,
      easeFactor: Math.max(MIN_EASE, round2(ease - 0.2)),
      lapses: lapses + 1,
      dueAt: new Date(now.getTime() + LEARNING_STEP_MS),
    };
  }

  // Standard SM-2 ease update.
  ease = Math.max(MIN_EASE, round2(ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))));

  let interval;
  if (reps === 0) interval = q === 5 ? 4 : 1;
  else if (reps === 1) interval = q === 5 ? 8 : 6;
  else {
    const base = Math.max(prevInterval, 1) * ease;
    const modifier = q === 3 ? 0.8 : q === 5 ? 1.3 : 1;
    interval = Math.round(base * modifier);
    interval = Math.max(interval, prevInterval + 1);
  }
  return {
    repetitions: reps + 1,
    intervalDays: interval,
    easeFactor: ease,
    lapses,
    dueAt: new Date(now.getTime() + interval * DAY_MS),
  };
}

/** @param {number} n */
function round2(n) {
  return Math.round(n * 100) / 100;
}
