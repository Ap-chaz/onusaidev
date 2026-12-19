/**
 * MySQL rows use snake_case columns. The services use camelCase objects. These mappers are the
 * only place where the two names meet.
 */

/** @param {any} row */
export function userRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    fullName: row.full_name,
    role: row.role,
    status: row.status,
    emailVerifiedAt: row.email_verified_at ?? null,
    institutionId: row.institution_id ?? null,
    studyLevel: row.study_level ?? null,
    language: row.language,
    lowDataMode: Boolean(row.low_data_mode),
    subscriptionTier: row.subscription_tier,
    planTier: row.plan_tier ?? "free",
    planExpiresAt: row.plan_expires_at ?? null,
    dailyCreditsRemaining: Number(row.daily_credits_remaining ?? 4),
    creditsResetAt: row.credits_reset_at ?? null,
    activeSessionToken: row.active_session_token ?? null,
    phoneNumber: row.phone_number ?? null,
    normalizedEmail: row.normalized_email ?? null,
    deviceHash: row.device_hash ?? null,
    freeCreditsEligible: row.free_credits_eligible === undefined ? true : Boolean(row.free_credits_eligible),
    institution: row.institution ?? null,
    studyYear: row.study_year ?? null,
    isVerifiedStudent: Boolean(row.is_verified_student),
    studentIdProofUrl: row.student_id_proof_url ?? null,
    bonusCredits: Number(row.bonus_credits ?? 0),
    lastLoginAt: row.last_login_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    passwordChangedAt: row.password_changed_at ?? null,
    failedLoginCount: Number(row.failed_login_count ?? 0),
    lockedUntil: row.locked_until ?? null,
    mfaEnabled: Boolean(row.mfa_enabled),
    mfaSecret: row.mfa_secret ?? null,
  };
}

/** @param {any} row */
export function sessionRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    tokenHash: row.token_hash,
    ipAddress: row.ip_address ?? null,
    userAgent: row.user_agent ?? null,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at ?? null,
    mfaVerifiedAt: row.mfa_verified_at ?? null,
  };
}

/** @param {any} row */
export function tokenRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    usedAt: row.used_at ?? null,
    createdAt: row.created_at,
  };
}

/** @param {any} row */
export function recoveryCodeRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    codeHash: row.code_hash,
    usedAt: row.used_at ?? null,
    createdAt: row.created_at,
  };
}

/** @param {any} row */
export function auditRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    actorId: row.actor_id ?? null,
    actorLabel: row.actor_label,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id ?? null,
    detail: row.detail,
    outcome: row.outcome,
    ipAddress: row.ip_address ?? null,
    userAgent: row.user_agent ?? null,
    requestId: row.request_id ?? null,
    createdAt: row.created_at,
  };
}
