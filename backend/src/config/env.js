import { z } from "zod";

/**
 * @typedef {object} AppConfig
 * @property {"development" | "test" | "production"} nodeEnv
 * @property {boolean} isProduction
 * @property {number} port
 * @property {string | null} dbHost
 * @property {number} dbPort
 * @property {string | null} dbUser
 * @property {string | null} dbPassword
 * @property {string | null} dbName
 * @property {boolean} dbSsl
 * @property {boolean} dbSslVerify
 * @property {number} dbPoolSize
 * @property {string} sessionSecret
 * @property {string[]} corsOrigins
 * @property {string} appOrigin
 * @property {number} trustProxy
 * @property {"debug" | "info" | "warn" | "error" | "silent"} logLevel
 * @property {number} maxPdfBytes
 * @property {string} version
 * @property {string | null} commit
 * @property {string} sessionCookieName
 * @property {string} csrfCookieName
 * @property {boolean} secureCookies
 * @property {number} sessionIdleAdminMinutes
 * @property {number} sessionIdleStudentMinutes
 * @property {number} sessionAbsoluteDays
 * @property {number} loginMaxAttempts
 * @property {number} loginLockoutMinutes
 * @property {boolean} adminMfaRequired
 */

const originPattern = /^https?:\/\/[^/\s]+$/;

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DB_HOST: z.string().trim().min(1).optional(),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().trim().min(1).optional(),
  DB_PASSWORD: z.string().optional(),
  DB_NAME: z.string().trim().min(1).optional(),
  DB_SSL: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  DB_SSL_VERIFY: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  DB_POOL_SIZE: z.coerce.number().int().min(1).max(50).default(10),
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
  SESSION_IDLE_ADMIN_MINUTES: z.coerce.number().int().min(1).max(1440).default(30),
  SESSION_IDLE_STUDENT_MINUTES: z.coerce.number().int().min(1).max(100_000).default(10_080),
  SESSION_ABSOLUTE_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(100).default(5),
  LOGIN_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  ADMIN_MFA_REQUIRED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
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

  if (!isTest) {
    for (const key of ["DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME"]) {
      if (!env[key]) problems.push(`${key} is required outside tests`);
    }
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

  // __Host- cookies require Secure, a path of / and no Domain. In development the app runs on
  // plain http, so the prefix is dropped there.
  const cookiePrefix = env.NODE_ENV === "production" ? "__Host-" : "";

  return {
    nodeEnv: env.NODE_ENV,
    isProduction: env.NODE_ENV === "production",
    port: env.PORT,
    dbHost: env.DB_HOST ?? null,
    dbPort: env.DB_PORT,
    dbUser: env.DB_USER ?? null,
    dbPassword: env.DB_PASSWORD ?? null,
    dbName: env.DB_NAME ?? null,
    dbSsl: env.DB_SSL,
    dbSslVerify: env.DB_SSL_VERIFY,
    dbPoolSize: env.DB_POOL_SIZE,
    sessionSecret: env.SESSION_SECRET ?? "test-only-session-secret-with-no-authority",
    corsOrigins,
    appOrigin,
    trustProxy: env.TRUST_PROXY,
    logLevel: env.LOG_LEVEL,
    maxPdfBytes: env.MAX_PDF_BYTES,
    version: env.APP_VERSION,
    commit: env.GIT_COMMIT ?? null,
    sessionCookieName: `${cookiePrefix}onus.sid`,
    csrfCookieName: `${cookiePrefix}onus.csrf`,
    secureCookies: env.NODE_ENV === "production",
    sessionIdleAdminMinutes: env.SESSION_IDLE_ADMIN_MINUTES,
    sessionIdleStudentMinutes: env.SESSION_IDLE_STUDENT_MINUTES,
    sessionAbsoluteDays: env.SESSION_ABSOLUTE_DAYS,
    loginMaxAttempts: env.LOGIN_MAX_ATTEMPTS,
    loginLockoutMinutes: env.LOGIN_LOCKOUT_MINUTES,
    adminMfaRequired: env.ADMIN_MFA_REQUIRED,
  };
}
