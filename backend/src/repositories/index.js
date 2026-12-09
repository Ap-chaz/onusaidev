import { createAcademicRepository } from "./academic.repository.js";
import { createAuditRepository } from "./audit.repository.js";
import { createRecoveryCodeRepository } from "./recovery-code.repository.js";
import { createSessionRepository } from "./session.repository.js";
import { createTokenRepository } from "./token.repository.js";
import { createUserRepository } from "./user.repository.js";

/**
 * One bundle of repositories per process, sharing the pool.
 *
 * @param {import("mysql2/promise").Pool} pool
 */
export function createRepositories(pool) {
  return {
    users: createUserRepository(pool),
    sessions: createSessionRepository(pool),
    resetTokens: createTokenRepository(pool, "passwordReset"),
    verifyTokens: createTokenRepository(pool, "emailVerification"),
    recoveryCodes: createRecoveryCodeRepository(pool),
    audit: createAuditRepository(pool),
    academic: createAcademicRepository(pool),
  };
}
