/**
 * Honest per-unit mastery. Every signal is earned from real activity; a unit the student has not
 * touched is "not started" instead of getting a made-up starting score.
 *
 *   quizzes      45%  accuracy, scaled by how many questions were answered (10 = full confidence)
 *   flashcards   35%  how well-retained the unit's cards are (21-day interval = fully retained)
 *   case briefs  20%  share of the unit's briefs opened and studied
 */
export const MASTERY_WEIGHTS = Object.freeze({ quiz: 0.45, flashcards: 0.35, briefs: 0.2 });
export const QUIZ_CONFIDENCE_ATTEMPTS = 10;
export const RETAINED_INTERVAL_DAYS = 21;
const WEAK_MIN_EVIDENCE = 5;
const WEAK_BELOW = 0.6;

/**
 * @param {{
 *   attempts: { correct: boolean }[],
 *   cards: { repetitions?: number, intervalDays?: number, lapses?: number, lastReviewedAt?: string }[],
 *   briefsTotal: number,
 *   briefsStudied: number,
 * }} input
 * @returns {{ status: "not_started"|"in_progress", mastery: number, weak: boolean, signals: { quizAccuracy: number|null, quizAttempts: number, cardsReviewed: number, cardsTotal: number, briefsStudied: number, briefsTotal: number } }}
 */
export function computeUnitMastery({ attempts, cards, briefsTotal, briefsStudied }) {
  const quizAttempts = attempts.length;
  const correct = attempts.filter((a) => a.correct).length;
  const quizAccuracy = quizAttempts ? correct / quizAttempts : null;
  const quizSignal =
    quizAccuracy === null ? 0 : quizAccuracy * Math.min(1, quizAttempts / QUIZ_CONFIDENCE_ATTEMPTS);

  const reviewed = cards.filter((c) => c.lastReviewedAt || (c.repetitions ?? 0) > 0);
  const retained = reviewed.reduce(
    (sum, c) => sum + Math.min(1, (c.intervalDays ?? 0) / RETAINED_INTERVAL_DAYS),
    0,
  );
  const cardSignal = cards.length ? retained / cards.length : 0;
  const briefSignal = briefsTotal ? Math.min(1, briefsStudied / briefsTotal) : 0;

  const signals = {
    quizAccuracy: quizAccuracy === null ? null : Math.round(quizAccuracy * 100),
    quizAttempts,
    cardsReviewed: reviewed.length,
    cardsTotal: cards.length,
    briefsStudied,
    briefsTotal,
  };
  if (!quizAttempts && !reviewed.length && !briefsStudied) {
    return { status: "not_started", mastery: 0, weak: false, signals };
  }
  const mastery = Math.round(
    100 *
      (MASTERY_WEIGHTS.quiz * quizSignal +
        MASTERY_WEIGHTS.flashcards * cardSignal +
        MASTERY_WEIGHTS.briefs * briefSignal),
  );
  // "Weak" needs real evidence of struggling, not merely little progress.
  const weakQuiz = quizAttempts >= WEAK_MIN_EVIDENCE && quizAccuracy < WEAK_BELOW;
  const lapseTotal = reviewed.reduce((n, c) => n + (c.lapses ?? 0), 0);
  const weakCards =
    reviewed.length >= WEAK_MIN_EVIDENCE && lapseTotal / (reviewed.length + lapseTotal) > 0.4;
  return { status: "in_progress", mastery, weak: weakQuiz || weakCards, signals };
}
