/**
 * Central plan & Daily Study Credit (DSC) configuration for Onus AI (LLB / KSL).
 * Prices are in KES. All daily resets are anchored to Africa/Nairobi (UTC+3).
 */

export const FREE_DAILY_CREDITS = 4;
export const EXAM_PASS_DAILY_CREDITS = 25;
export const SEMESTER_PASS_DAILY_CREDITS = 25;
export const ANNUAL_PRO_DAILY_CREDITS = 40;

export const FREE_DAILY_TUTOR_LIMIT = FREE_DAILY_CREDITS;
export const PAID_DAILY_TUTOR_LIMIT = EXAM_PASS_DAILY_CREDITS;

const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const QUICK_TOPUP_BONUS_CREDITS = 15;
export const QUICK_TOPUP_KES = 50;

export const PLAN_DAILY_CREDITS = Object.freeze({
  free: FREE_DAILY_CREDITS,
  exam_pass: EXAM_PASS_DAILY_CREDITS,
  semester_pass: SEMESTER_PASS_DAILY_CREDITS,
  annual_pro: ANNUAL_PRO_DAILY_CREDITS,
});

export const PLAN_DURATIONS_DAYS = Object.freeze({
  free: null,
  topup_15: null,
  exam_pass: 7,
  semester_pass: 120,
  annual_pro: 365,
});

export const BILLING_PLANS = [
  {
    id: "free",
    name: { en: "Free Starter", sw: "Mpango wa Bure" },
    badge: { en: "Free", sw: "Bure" },
    blurb: {
      en: "4 daily study credits plus unlimited cached case briefs and flashcards.",
      sw: "Mikopo 4 ya masomo kila siku pamoja na muhtasari wa kesi na kadi.",
    },
    monthlyKes: 0,
    examSeasonKes: 0,
    priceKes: 0,
    durationDaysLabel: "Ongoing",
    dailyCredits: FREE_DAILY_CREDITS,
    dailyTutorLimit: FREE_DAILY_CREDITS,
    durationDays: { monthly: null, exam_season: null },
    features: {
      en: [
        `${FREE_DAILY_CREDITS} daily study credits (resets 00:00 EAT)`,
        "Unlimited cached case briefs & flashcards",
        "Free Academic Library daily lecture notes",
      ],
      sw: [
        `Mikopo ${FREE_DAILY_CREDITS} ya masomo kwa siku (huwekwa upya 00:00 EAT)`,
        "Muhtasari wa kesi na kadi bila kikomo",
        "Maelezo ya mihadhara ya bure kwenye Maktaba",
      ],
    },
  },
  {
    id: "topup_15",
    name: { en: "Quick Top-Up (+15 credits)", sw: "Nyongeza ya Haraka (+15)" },
    badge: { en: "Emergency Top-Up", sw: "Nyongeza ya Dharura" },
    blurb: {
      en: "One-time KES 50 M-Pesa boost: +15 bonus credits that never reset at midnight.",
      sw: "Ongeza mikopo 15 ya ziada kwa KES 50 — haiishi usiku wa manane.",
    },
    monthlyKes: QUICK_TOPUP_KES,
    examSeasonKes: QUICK_TOPUP_KES,
    priceKes: QUICK_TOPUP_KES,
    bonusCredits: QUICK_TOPUP_BONUS_CREDITS,
    durationDaysLabel: "No expiry",
    dailyCredits: 0,
    dailyTutorLimit: 0,
    durationDays: { monthly: null, exam_season: null },
    features: {
      en: [
        `+${QUICK_TOPUP_BONUS_CREDITS} bonus study credits immediately`,
        "Never resets at midnight",
        "Used only after daily credits reach 0",
      ],
      sw: [
        `Mikopo +${QUICK_TOPUP_BONUS_CREDITS} ya ziada mara moja`,
        "Haiwekwi upya usiku wa manane",
        "Hutumika tu baada ya mikopo ya siku kuisha",
      ],
    },
  },
  {
    id: "exam_pass",
    name: { en: "7-Day Exam Pass", sw: "Kibali cha Mtihani (Siku 7)" },
    badge: { en: "Most Popular for CATs", sw: "Maarufu kwa CATs" },
    blurb: {
      en: "One-time M-Pesa pass for CATs and finals: 25 daily credits, PDF notes, IRAC & Solo Moot.",
      sw: "Malipo ya mara moja kwa M-Pesa: mikopo 25 kwa siku, PDF, IRAC na Moot Court.",
    },
    monthlyKes: 150,
    examSeasonKes: 150,
    priceKes: 150,
    durationDaysLabel: "7 days",
    dailyCredits: EXAM_PASS_DAILY_CREDITS,
    dailyTutorLimit: EXAM_PASS_DAILY_CREDITS,
    durationDays: { monthly: 7, exam_season: 7 },
    features: {
      en: [
        `${EXAM_PASS_DAILY_CREDITS} daily study credits for 7 days`,
        "Full IRAC Problem Pipeline & Solo Moot Court",
        "Turn into Notes + PDF note exports",
      ],
      sw: [
        `Mikopo ${EXAM_PASS_DAILY_CREDITS} ya masomo kwa siku 7`,
        "Uchambuzi kamili wa IRAC na Moot Court",
        "Hifadhi maelezo na pakua PDF",
      ],
    },
  },
  {
    id: "semester_pass",
    name: { en: "120-Day Semester Pass", sw: "Kibali cha Muhula (Siku 120)" },
    badge: { en: "Best Value", sw: "Thamani Bora" },
    blurb: {
      en: "Full semester access: 25 daily credits, Onus Connect Pro, and offline study packs.",
      sw: "Muhula mzima: mikopo 25 kwa siku, Onus Connect Pro na vifurushi vya nje ya mtandao.",
    },
    monthlyKes: 750,
    examSeasonKes: 750,
    priceKes: 750,
    durationDaysLabel: "120 days",
    dailyCredits: SEMESTER_PASS_DAILY_CREDITS,
    dailyTutorLimit: SEMESTER_PASS_DAILY_CREDITS,
    durationDays: { monthly: 120, exam_season: 120 },
    features: {
      en: [
        `${SEMESTER_PASS_DAILY_CREDITS} daily study credits for 120 days`,
        "Onus Connect Pro (Live Moot Matchmaking & Peer IRAC)",
        "Full Academic Library, offline packs & PDF notes",
      ],
      sw: [
        `Mikopo ${SEMESTER_PASS_DAILY_CREDITS} ya masomo kwa siku 120`,
        "Onus Connect Pro (Mechi za Moot na Mapitio ya IRAC)",
        "Maktaba kamili, vifurushi vya nje ya mtandao na PDF",
      ],
    },
  },
  {
    id: "annual_pro",
    name: { en: "KSL & Annual Pro", sw: "KSL na Pro ya Mwaka" },
    badge: { en: "KSL & Pro", sw: "KSL na Pro" },
    blurb: {
      en: "365 days of 40 daily credits, priority reasoning, and full KSL Bar & LLB prep.",
      sw: "Siku 365 za mikopo 40 kwa siku, uchambuzi wa kina na maandalizi ya KSL.",
    },
    monthlyKes: 2800,
    examSeasonKes: 2800,
    priceKes: 2800,
    durationDaysLabel: "365 days",
    dailyCredits: ANNUAL_PRO_DAILY_CREDITS,
    dailyTutorLimit: ANNUAL_PRO_DAILY_CREDITS,
    durationDays: { monthly: 365, exam_season: 365 },
    features: {
      en: [
        `${ANNUAL_PRO_DAILY_CREDITS} daily study credits for 365 days`,
        "Priority reasoning & independent critic verification",
        "All Connect Pro, IRAC, Moot, offline packs & PDF exports",
      ],
      sw: [
        `Mikopo ${ANNUAL_PRO_DAILY_CREDITS} ya masomo kwa siku 365`,
        "Uchambuzi wa kina na uhakiki huru wa hoja",
        "Huduma zote za Connect Pro, IRAC, Moot na PDF",
      ],
    },
  },
];

/**
 * Normalize legacy or mixed-case plan tier names to canonical values.
 *
 * @param {string | null | undefined} raw
 * @returns {"free" | "exam_pass" | "semester_pass" | "annual_pro"}
 */
export function normalizePlanTier(raw) {
  const s = String(raw ?? "free")
    .trim()
    .toLowerCase();
  if (s === "topup_15") return "topup_15";
  if (s === "exam_pass" || s === "exam_crunch") return "exam_pass";
  if (s === "semester_pass" || s === "semester_scholar") return "semester_pass";
  if (s === "annual_pro" || s === "institutional" || s === "premium") return "annual_pro";
  return "free";
}

/**
 * Return the next 00:00:00 Africa/Nairobi (UTC+3) boundary as a UTC Date.
 *
 * @param {Date} [at]
 * @returns {Date}
 */
export function nextNairobiMidnight(at = new Date()) {
  const eatMs = at.getTime() + EAT_OFFSET_MS;
  const nextEatMidnightMs = (Math.floor(eatMs / DAY_MS) + 1) * DAY_MS;
  return new Date(nextEatMidnightMs - EAT_OFFSET_MS);
}

/**
 * Return the YYYY-MM-DD calendar date in Africa/Nairobi (UTC+3).
 *
 * @param {Date} [at]
 * @returns {string}
 */
export function nairobiUsageDate(at = new Date()) {
  return new Date(at.getTime() + EAT_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Resolve daily credit allowance for a user.
 *
 * @param {{ role?: string, planTier?: string, subscriptionTier?: string, freeCreditsEligible?: boolean }} user
 * @returns {number | null} null means unlimited (ADMIN)
 */
export function resolvePlanDailyCredits(user) {
  if (!user) return 0;
  if (String(user.role ?? "").toUpperCase() === "ADMIN") return null;
  const tier = normalizePlanTier(user.planTier ?? user.subscriptionTier);
  if (tier === "free") {
    return user.freeCreditsEligible === false ? 0 : FREE_DAILY_CREDITS;
  }
  return PLAN_DAILY_CREDITS[tier] ?? FREE_DAILY_CREDITS;
}

/**
 * Resolve the effective daily tutor limit for a user (legacy helper).
 *
 * @param {{ role?: string, planTier?: string, subscriptionTier?: string, freeCreditsEligible?: boolean }} user
 * @param {{ studentDailyLimit?: number, lecturerDailyLimit?: number }} [settings]
 * @returns {number | null} null means unlimited
 */
export function resolveDailyTutorLimit(user, settings) {
  if (String(user?.role ?? "").toUpperCase() === "ADMIN") return null;
  if (String(user?.role ?? "").toUpperCase() === "LECTURER" && settings?.lecturerDailyLimit) {
    return settings.lecturerDailyLimit;
  }
  return resolvePlanDailyCredits(user);
}

/**
 * Whether a user has any paid pass (or staff role).
 *
 * @param {{ role?: string, planTier?: string, subscriptionTier?: string }} user
 * @returns {boolean}
 */
export function hasOfflinePackAccess(user) {
  if (!user) return false;
  const role = String(user.role ?? "").toUpperCase();
  if (role === "ADMIN" || role === "LECTURER") return true;
  const tier = normalizePlanTier(user.planTier ?? user.subscriptionTier);
  return tier !== "free";
}

/**
 * Whether a user has access to paid study features (e.g. turning AI answers into notes).
 *
 * @param {{ id?: string, role?: string, planTier?: string, subscriptionTier?: string }} user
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
 * Semester Pass and Annual Pro (plus staff and active ALL_PREMIUM entitlements).
 *
 * @param {{ id?: string, role?: string, planTier?: string, subscriptionTier?: string }} user
 * @param {any} [repos]
 * @returns {Promise<boolean>}
 */
export async function hasConnectProAccess(user, repos) {
  if (!user) return false;
  const role = String(user.role ?? "").toUpperCase();
  if (role === "ADMIN" || role === "LECTURER") return true;
  const tier = normalizePlanTier(user.planTier ?? user.subscriptionTier);
  if (tier === "semester_pass" || tier === "annual_pro") {
    return true;
  }
  if (repos?.materials?.hasActiveEntitlement) {
    return repos.materials.hasActiveEntitlement({ userId: user.id });
  }
  return false;
}

/**
 * Look up a paid plan amount and duration in KES.
 *
 * @param {string} planId
 * @param {string} [billingCycle]
 */
export function getPlanCharge(planId, billingCycle = "monthly") {
  const canonical = normalizePlanTier(planId);
  const plan = BILLING_PLANS.find((p) => p.id === canonical);
  if (!plan || plan.id === "free") return null;
  if (canonical === "topup_15") {
    return {
      plan,
      cycle: "monthly",
      amountKes: QUICK_TOPUP_KES,
      durationDays: null,
      bonusCredits: QUICK_TOPUP_BONUS_CREDITS,
    };
  }
  const durationDays = PLAN_DURATIONS_DAYS[canonical] ?? 7;
  return {
    plan,
    cycle: billingCycle === "exam_season" ? "exam_season" : "monthly",
    amountKes: plan.priceKes,
    durationDays,
    bonusCredits: 0,
  };
}
