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
