/**
 * Central plan & quota configuration for Onus AI (LLB / KSL).
 * Prices are in KES. Adjust figures here to tune tiers or daily limits.
 */

export const FREE_DAILY_TUTOR_LIMIT = 5;
export const PAID_DAILY_TUTOR_LIMIT = 100;

export const BILLING_PLANS = [
  {
    id: "free",
    name: { en: "Free Starter", sw: "Mpango wa Bure" },
    badge: { en: "Free", sw: "Bure" },
    blurb: {
      en: "Daily grounded Kenyan law study and free lecture notes.",
      sw: "Masomo ya kila siku yenye vyanzo vilivyothibitishwa.",
    },
    monthlyKes: 0,
    examSeasonKes: 0,
    dailyTutorLimit: FREE_DAILY_TUTOR_LIMIT,
    durationDays: { monthly: null, exam_season: null },
    features: {
      en: [
        `${FREE_DAILY_TUTOR_LIMIT} grounded tutor queries per day`,
        "Free Academic Library daily lecture notes",
        "Case briefs, citation graph & flashcards",
      ],
      sw: [
        `Maswali ${FREE_DAILY_TUTOR_LIMIT} ya mkufunzi kwa siku`,
        "Maelezo ya mihadhara ya bure kwenye Maktaba",
        "Muhtasari wa kesi, grafu ya marejeleo na kadi",
      ],
    },
  },
  {
    id: "semester_scholar",
    name: { en: "Student", sw: "Mwanafunzi" },
    badge: { en: "Student", sw: "Mwanafunzi" },
    blurb: {
      en: "Consistent daily study with higher limits, offline packs, and library access.",
      sw: "Masomo ya kina kwa muhula mzima pamoja na vifurushi vya nje ya mtandao.",
    },
    monthlyKes: 200,
    examSeasonKes: 500,
    dailyTutorLimit: PAID_DAILY_TUTOR_LIMIT,
    durationDays: { monthly: 30, exam_season: 120 },
    features: {
      en: [
        `${PAID_DAILY_TUTOR_LIMIT} grounded tutor queries per day`,
        "Full Academic Library & offline study packs",
        "Study groups, quizzes & revision tracking",
      ],
      sw: [
        `Maswali ${PAID_DAILY_TUTOR_LIMIT} ya mkufunzi kwa siku`,
        "Maktaba kamili ya masomo na vifurushi vya nje ya mtandao",
        "Vikundi vya masomo, majaribio na ufuatiliaji wa maendeleo",
      ],
    },
  },
  {
    id: "exam_crunch",
    name: { en: "Exam Pass", sw: "Kibali cha Mtihani" },
    badge: { en: "Exam Pass", sw: "Mtihani" },
    blurb: {
      en: "Built for CATs and finals: IRAC practice, past papers, Moot Court & premium PDFs.",
      sw: "Kwa msimu wa mitihani: mazoezi ya IRAC, mitihani iliyopita na Moot Court.",
    },
    monthlyKes: 150,
    examSeasonKes: 400,
    dailyTutorLimit: PAID_DAILY_TUTOR_LIMIT,
    durationDays: { monthly: 7, exam_season: 45 },
    features: {
      en: [
        `${PAID_DAILY_TUTOR_LIMIT} grounded tutor queries per day`,
        "Unlimited IRAC practice & past papers",
        "Solo Moot Court & Premium revision packs",
      ],
      sw: [
        `Maswali ${PAID_DAILY_TUTOR_LIMIT} ya mkufunzi kwa siku`,
        "Mazoezi yasiyo na kikomo ya IRAC na mitihani iliyopita",
        "Moot Court na vifurushi vya marudio vya Premium",
      ],
    },
  },
];

/**
 * Resolve the effective daily tutor limit for a user.
 *
 * @param {{ role?: string, subscriptionTier?: string }} user
 * @param {{ studentDailyLimit: number, lecturerDailyLimit: number }} settings
 * @returns {number | null} null means unlimited
 */
export function resolveDailyTutorLimit(user, settings) {
  if (user.role === "ADMIN") return null;
  if (user.role === "LECTURER") return settings.lecturerDailyLimit;
  const tier = String(user.subscriptionTier ?? "FREE").toUpperCase();
  if (tier === "EXAM_CRUNCH" || tier === "SEMESTER_SCHOLAR" || tier === "INSTITUTIONAL") {
    return Math.max(settings.studentDailyLimit, PAID_DAILY_TUTOR_LIMIT);
  }
  return Math.min(settings.studentDailyLimit, FREE_DAILY_TUTOR_LIMIT);
}

/**
 * Whether a user can download offline study packs.
 *
 * @param {{ role?: string, subscriptionTier?: string }} user
 * @returns {boolean}
 */
export function hasOfflinePackAccess(user) {
  if (!user) return false;
  if (user.role === "ADMIN" || user.role === "LECTURER") return true;
  const tier = String(user.subscriptionTier ?? "FREE").toUpperCase();
  return (
    tier === "EXAM_CRUNCH" ||
    tier === "SEMESTER_SCHOLAR" ||
    tier === "INSTITUTIONAL" ||
    tier === "PREMIUM"
  );
}

/**
 * Whether a user has access to paid study features (e.g. turning AI answers into notes).
 * Unlocked for all paid plans (Exam Crunch, Semester Scholar+), staff/admin, and active entitlements.
 *
 * @param {{ id?: string, role?: string, subscriptionTier?: string }} user
 * @param {any} [repos]
 * @returns {Promise<boolean>}
 */
export async function hasPaidFeatureAccess(user, repos) {
  if (hasOfflinePackAccess(user)) return true;
  if (repos?.materials?.hasActiveEntitlement && user?.id) {
    return repos.materials.hasActiveEntitlement({ userId: user.id });
  }
  return false;
}

/**
 * Whether a user has paid Onus Connect Pro access (live moot matchmaking & peer IRAC review).
 * Strictly `semester_scholar` and up (plus staff and active ALL_PREMIUM entitlements).
 *
 * @param {{ id?: string, role?: string, subscriptionTier?: string }} user
 * @param {any} [repos]
 * @returns {Promise<boolean>}
 */
export async function hasConnectProAccess(user, repos) {
  if (!user) return false;
  if (user.role === "ADMIN" || user.role === "LECTURER") return true;
  const tier = String(user.subscriptionTier ?? "FREE").toUpperCase();
  if (tier === "SEMESTER_SCHOLAR" || tier === "INSTITUTIONAL" || tier === "PREMIUM") {
    return true;
  }
  if (repos?.materials?.hasActiveEntitlement) {
    return repos.materials.hasActiveEntitlement({ userId: user.id });
  }
  return false;
}

/**
 * Look up a paid plan amount in KES.
 *
 * @param {string} planId
 * @param {"monthly" | "exam_season"} cycle
 */
export function getPlanCharge(planId, cycle = "monthly") {
  const plan = BILLING_PLANS.find((p) => p.id === planId);
  if (!plan || plan.id === "free") return null;
  const normalizedCycle = cycle === "exam_season" ? "exam_season" : "monthly";
  const amountKes = normalizedCycle === "exam_season" ? plan.examSeasonKes : plan.monthlyKes;
  const durationDays = plan.durationDays[normalizedCycle] ?? 30;
  return { plan, cycle: normalizedCycle, amountKes, durationDays };
}
