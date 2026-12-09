import { createLogger } from "../../src/lib/logger.js";

/**
 * @param {Partial<import("../../src/config/env.js").AppConfig>} [overrides]
 * @returns {import("../../src/config/env.js").AppConfig}
 */
export function testConfig(overrides = {}) {
  return {
    nodeEnv: "test",
    isProduction: false,
    port: 4000,
    dbHost: null,
    dbPort: 3306,
    dbUser: null,
    dbPassword: null,
    dbName: null,
    dbSsl: false,
    dbSslVerify: true,
    dbPoolSize: 10,
    sessionSecret: "test-session-secret-0123456789abcdef",
    corsOrigins: ["http://localhost:3000"],
    appOrigin: "http://localhost:3000",
    trustProxy: 0,
    logLevel: "silent",
    maxPdfBytes: 20 * 1024 * 1024,
    version: "test",
    commit: null,
    sessionCookieName: "onus.sid",
    csrfCookieName: "onus.csrf",
    secureCookies: false,
    sessionIdleAdminMinutes: 30,
    sessionIdleStudentMinutes: 10_080,
    sessionAbsoluteDays: 30,
    loginMaxAttempts: 5,
    loginLockoutMinutes: 15,
    adminMfaRequired: true,
    ...overrides,
  };
}

export const silentLogger = () => createLogger(testConfig());
