import { normalizePlanTier, resolvePlanDailyCredits } from "../config/plans.js";

/**
 * Normalize legacy/alias institution names (e.g. "JKUAT Karen" -> "JKUAT Karen Campus")
 * so leaderboards, user directories, and profile displays match consistently.
 *
 * @param {string | null | undefined} rawName
 * @param {string} [fallback="Kenyan Law School"]
 */
export function canonicalInstitution(rawName, fallback = "Kenyan Law School") {
  const trimmed = String(rawName || fallback).trim();
  const lower = trimmed.toLowerCase();
  if (lower === "jkuat karen" || lower === "jkuat karen campus") {
    return { key: "jkuat-karen-campus", label: "JKUAT Karen Campus" };
  }
  return { key: lower, label: trimmed };
}

/**
 * Public shape of a user. Roles, statuses and tiers are lower case, matching the frontend DTOs.
 * Password hash, TOTP secret and lockout counters never leave the service.
 *
 * @param {Record<string, any>} user
 */
export function toUserDto(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: String(user.role).toLowerCase(),
    status: String(user.status).toLowerCase(),
    emailVerified: Boolean(user.emailVerifiedAt),
    institutionId: user.institutionId ?? null,
    studyLevel: user.studyLevel ?? null,
    language: String(user.language ?? "EN").toLowerCase(),
    lowDataMode: Boolean(user.lowDataMode),
    subscriptionTier: String(user.subscriptionTier ?? "FREE").toLowerCase(),
    planTier: normalizePlanTier(user.planTier ?? user.subscriptionTier),
    planExpiresAt: user.planExpiresAt ?? null,
    dailyCreditsRemaining: Number(user.dailyCreditsRemaining ?? 4),
    dailyCreditsLimit: resolvePlanDailyCredits(user),
    bonusCredits: Number(user.bonusCredits ?? 0),
    creditsResetAt: user.creditsResetAt ?? null,
    freeCreditsEligible: user.freeCreditsEligible !== false,
    phoneNumber: user.phoneNumber ?? null,
    institution: user.institution ? canonicalInstitution(user.institution).label : null,
    studyYear: user.studyYear ?? null,
    isVerifiedStudent: Boolean(user.isVerifiedStudent || String(user.email ?? "").toLowerCase().endsWith(".ac.ke")),
    studentIdProofUrl: user.studentIdProofUrl ?? null,
    mfaEnabled: Boolean(user.mfaEnabled),
    createdAt: user.createdAt ?? null,
  };
}

/**
 * @param {Record<string, any>} entry
 */
export function toAuditDto(entry) {
  return {
    id: String(entry.id),
    actorId: entry.actorId ?? null,
    actorLabel: entry.actorLabel,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId ?? null,
    detail: entry.detail,
    outcome: String(entry.outcome).toLowerCase(),
    ipAddress: entry.ipAddress ?? null,
    createdAt: entry.createdAt,
  };
}

/**
 * Format a Date or yyyy-mm-dd string as an ISO calendar date.
 *
 * @param {Date | string | null | undefined} value
 * @returns {string | undefined}
 */
function formatLectureDate(value) {
  if (!value) return undefined;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

/**
 * Public shape of a library material. Storage keys and file hashes never leave the service.
 *
 * @param {Record<string, any>} material
 */
export function toMaterialDto(material) {
  return {
    id: material.id,
    title: material.title,
    description: material.description,
    institutionId: material.institutionId,
    programmeId: material.programmeId,
    yearId: material.yearId,
    semesterId: material.semesterId,
    unitId: material.unitId,
    sharedUnitCode: material.sharedUnitCode ?? null,
    category: material.category,
    access: String(material.accessLevel).toLowerCase(),
    status: String(material.status).toLowerCase(),
    reviewStatus: String(material.reviewStatus ?? "APPROVED").toLowerCase(),
    rejectionReason: material.rejectionReason ?? null,
    reviewedAt:
      material.reviewedAt instanceof Date
        ? material.reviewedAt.toISOString()
        : (material.reviewedAt ?? null),
    uploaderRole: String(material.uploaderRole ?? "ADMIN").toLowerCase(),
    indexingStatus: String(material.indexingStatus ?? "NONE").toLowerCase(),
    indexingError: material.indexingError ?? null,
    ...(material.lectureDate ? { lectureDate: formatLectureDate(material.lectureDate) } : {}),
    file: {
      name: material.fileName ?? "document.pdf",
      sizeBytes: Number(material.fileSizeBytes ?? 0),
      mimeType: "application/pdf",
    },
    versionNumber: Number(material.versionNumber ?? 1),
    uploadedAt: material.createdAt instanceof Date ? material.createdAt.toISOString() : material.createdAt,
    updatedAt: material.updatedAt instanceof Date ? material.updatedAt.toISOString() : material.updatedAt,
    downloads: Number(material.downloadCount ?? 0),
  };
}
