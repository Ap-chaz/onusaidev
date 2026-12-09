import type { AppConfig } from "../../src/config/env.js";
import { createLogger } from "../../src/lib/logger.js";

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: "test",
    isProduction: false,
    port: 4000,
    databaseUrl: null,
    sessionSecret: "test-session-secret-0123456789abcdef",
    corsOrigins: ["http://localhost:3000"],
    appOrigin: "http://localhost:3000",
    trustProxy: 0,
    logLevel: "silent",
    maxPdfBytes: 20 * 1024 * 1024,
    version: "test",
    commit: null,
    ...overrides,
  };
}

export const silentLogger = () => createLogger(testConfig());
