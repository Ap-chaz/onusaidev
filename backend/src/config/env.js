import { z } from "zod";

/**
 * @typedef {object} AppConfig
 * @property {"development" | "test" | "production"} nodeEnv
 * @property {boolean} isProduction
 * @property {number} port
 * @property {string | null} databaseUrl
 * @property {string} sessionSecret
 * @property {string[]} corsOrigins
 * @property {string} appOrigin
 * @property {number} trustProxy
 * @property {"debug" | "info" | "warn" | "error" | "silent"} logLevel
 * @property {number} maxPdfBytes
 * @property {string} version
 * @property {string | null} commit
 */

const originPattern = /^https?:\/\/[^/\s]+$/;

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().trim().min(1).optional(),
  SESSION_SECRET: z.string().optional(),
  CORS_ORIGINS: z.string().trim().min(1).default("http://localhost:3000"),
  APP_ORIGIN: z.string().trim().min(1).default("http://localhost:3000"),
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(1),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
  MAX_PDF_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .default(20 * 1024 * 1024),
  APP_VERSION: z.string().trim().min(1).default("0.1.0"),
  GIT_COMMIT: z.string().trim().optional(),
});

/**
 * @param {string} value
 * @returns {string[]}
 */
function splitOrigins(value) {
  return value
    .split(",")
    .map((part) => part.trim().replace(/\/$/, ""))
    .filter((part) => part.length > 0);
}

export class EnvironmentError extends Error {
  /** @param {string[]} problems */
  constructor(problems) {
    super(`Invalid environment configuration:\n- ${problems.join("\n- ")}`);
    this.name = "EnvironmentError";
  }
}

/**
 * Parse and validate environment variables.
 * Throws EnvironmentError with every problem listed, so a bad deploy fails at boot.
 *
 * @param {Record<string, string | undefined>} [source]
 * @returns {AppConfig}
 */
export function loadEnv(source = process.env) {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new EnvironmentError(
      parsed.error.issues.map((issue) => {
        const key = issue.path.map(String).join(".") || "environment";
        return `${key}: ${issue.message}`;
      }),
    );
  }

  const env = parsed.data;
  /** @type {string[]} */
  const problems = [];
  const isTest = env.NODE_ENV === "test";

  if (!isTest && !env.DATABASE_URL) {
    problems.push("DATABASE_URL is required outside tests");
  }
  if (env.DATABASE_URL && !/^mysql(s)?:\/\//i.test(env.DATABASE_URL)) {
    problems.push("DATABASE_URL must be a mysql:// connection string");
  }
  if (!isTest && (env.SESSION_SECRET ?? "").length < 32) {
    problems.push("SESSION_SECRET is required and must be at least 32 characters");
  }

  const corsOrigins = splitOrigins(env.CORS_ORIGINS);
  if (corsOrigins.length === 0) {
    problems.push("CORS_ORIGINS must list at least one origin");
  }
  for (const origin of corsOrigins) {
    if (!originPattern.test(origin)) {
      problems.push(
        `CORS_ORIGINS entry "${origin}" must be an origin such as https://app.example.com`,
      );
    }
  }

  const appOrigin = env.APP_ORIGIN.replace(/\/$/, "");
  if (!originPattern.test(appOrigin)) {
    problems.push(`APP_ORIGIN "${env.APP_ORIGIN}" must be an origin such as https://app.example.com`);
  }

  if (problems.length > 0) throw new EnvironmentError(problems);

  return {
    nodeEnv: env.NODE_ENV,
    isProduction: env.NODE_ENV === "production",
    port: env.PORT,
    databaseUrl: env.DATABASE_URL ?? null,
    sessionSecret: env.SESSION_SECRET ?? "test-only-session-secret-with-no-authority",
    corsOrigins,
    appOrigin,
    trustProxy: env.TRUST_PROXY,
    logLevel: env.LOG_LEVEL,
    maxPdfBytes: env.MAX_PDF_BYTES,
    version: env.APP_VERSION,
    commit: env.GIT_COMMIT ?? null,
  };
}
