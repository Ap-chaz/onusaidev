import { createAcademicRepository } from "./academic.repository.js";
import { createAdminConsoleRepository } from "./admin-console.repository.js";
import { createAiRepository } from "./ai.repository.js";
import { createAuditRepository } from "./audit.repository.js";
import { createBillingRepository } from "./billing.repository.js";
import { createConnectRepository } from "./connect.repository.js";
import { createLecturerRepository } from "./lecturer.repository.js";
import { createMaterialRepository } from "./material.repository.js";
import { createPlatformUsageRepository } from "./platform-usage.repository.js";
import { createRecoveryCodeRepository } from "./recovery-code.repository.js";
import { createSessionRepository } from "./session.repository.js";
import { createStudyRepository } from "./study.repository.js";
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
    materials: createMaterialRepository(pool),
    adminConsole: createAdminConsoleRepository(pool),
    study: createStudyRepository(pool),
    lecturer: createLecturerRepository(pool),
    ai: createAiRepository(pool),
    billing: createBillingRepository(pool),
    connect: createConnectRepository(pool),
    platformUsage: createPlatformUsageRepository(pool),
  };
}
