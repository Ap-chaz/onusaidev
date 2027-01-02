import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const here = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(here, "../..");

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
 * @property {"local" | "r2"} storageDriver
 * @property {string | null} r2AccountId
 * @property {string | null} r2AccessKeyId
 * @property {string | null} r2SecretAccessKey
 * @property {string | null} r2Bucket
 * @property {string | null} clamavHost
 * @property {number} clamavPort
 * @property {number} signedUrlTtlSeconds
 * @property {string} uploadTempDir
 * @property {string | null} aiApiKey
 * @property {string | null} geminiApiKey
 * @property {string | null} groqApiKey
 * @property {string} aiModel
 * @property {string} aiModelSimple
 * @property {string} aiModelProblem
 * @property {string} aiModelIrac
 * @property {string} aiModelMoot
 * @property {boolean} aiModelRouting
 * @property {string} aiCriticModel
 * @property {string[]} aiFallbackModels
 * @property {number} aiTimeoutMs
 * @property {number} aiTimeoutSimpleMs
 * @property {number} aiTimeoutProblemMs
 * @property {number} aiTimeoutIracMs
 * @property {number} aiTimeoutMootMs
 * @property {number} aiTimeoutCriticMs
 * @property {string} aiBaseUrl
 * @property {string | null} embeddingApiKey
 * @property {string | null} embeddingBaseUrl
 * @property {string | null} embeddingModel
 * @property {number} embeddingDimensions
 * @property {number} embeddingTimeoutMs
 * @property {"log" | "brevo"} mailProvider
 * @property {string | null} brevoApiKey
 * @property {string | null} mailFromEmail
 * @property {string} mailFromName
 * @property {string} brevoApiUrl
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
  STORAGE_DRIVER: z.enum(["local", "r2"]).optional(),
  R2_ACCOUNT_ID: z.string().trim().min(1).optional(),
  R2_ACCESS_KEY_ID: z.string().trim().min(1).optional(),
  R2_SECRET_ACCESS_KEY: z.string().trim().min(1).optional(),
  R2_BUCKET: z.string().trim().min(1).optional(),
  CLAMAV_HOST: z.string().trim().min(1).optional(),
  CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
  ALLOW_STRUCTURAL_PDF_SCAN_ONLY: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(15).max(300).default(60),
  UPLOAD_TEMP_DIR: z.string().trim().min(1).optional(),
  PRIVATE_STORAGE_DIR: z.string().trim().min(1).optional(),
  AI_PROVIDER: z.enum(["grounded", "openai", "openrouter", "gemini", "groq"]).default("grounded"),
  AI_API_KEY: z.string().trim().min(1).optional(),
  GEMINI_API_KEY: z.string().trim().min(1).optional(),
  GROQ_API_KEY: z.string().trim().min(1).optional(),
  AI_MODEL: z.string().trim().min(1).default("gpt-4o-mini"),
  AI_MODEL_SIMPLE: z.string().trim().min(1).optional(),
  AI_MODEL_PROBLEM: z.string().trim().min(1).optional(),
  AI_MODEL_IRAC: z.string().trim().min(1).optional(),
  AI_MODEL_MOOT: z.string().trim().min(1).optional(),
  AI_MODEL_ROUTING: z.enum(["on", "off"]).default("on"),
  AI_CRITIC_MODEL: z.string().trim().min(1).optional(),
  AI_FALLBACK_MODELS: z.string().trim().optional(),
  AI_TIMEOUT_MS: z.coerce.number().int().min(5000).max(300_000).default(90_000),
  AI_TIMEOUT_SIMPLE_MS: z.coerce.number().int().min(5000).max(300_000).default(30_000),
  AI_TIMEOUT_PROBLEM_MS: z.coerce.number().int().min(5000).max(300_000).default(75_000),
  AI_TIMEOUT_IRAC_MS: z.coerce.number().int().min(5000).max(300_000).default(75_000),
  AI_TIMEOUT_MOOT_MS: z.coerce.number().int().min(5000).max(300_000).default(60_000),
  AI_TIMEOUT_CRITIC_MS: z.coerce.number().int().min(5000).max(300_000).default(45_000),
  AI_BASE_URL: z.string().trim().min(1).optional(),
  EMBEDDING_API_KEY: z.string().trim().min(1).optional(),
  EMBEDDING_BASE_URL: z.string().trim().min(1).optional(),
  EMBEDDING_MODEL: z.string().trim().min(1).optional(),
  EMBEDDING_DIMENSIONS: z.coerce.number().int().min(64).max(3072).default(768),
  EMBEDDING_TIMEOUT_MS: z.coerce.number().int().min(500).max(60_000).default(4_000),
  MAIL_PROVIDER: z.enum(["log", "brevo"]).default("log"),
  BREVO_API_KEY: z.string().trim().min(1).optional(),
  MAIL_FROM_EMAIL: z.string().trim().email().optional(),
  MAIL_FROM_NAME: z.string().trim().min(1).default("Onus AI"),
  BREVO_API_URL: z.string().trim().url().default("https://api.brevo.com/v3/smtp/email"),
  GLOBAL_EXTERNAL_AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(100_000).default(1650),
  INTASEND_PUBLISHABLE_KEY: z.string().trim().min(1).optional(),
  INTASEND_SECRET_KEY: z.string().trim().min(1).optional(),
  INTASEND_WEBHOOK_SECRET: z.string().trim().min(1).optional(),
  INTASEND_TEST_MODE: z.enum(["true", "false"]).default("false"),
});

/** Models Google has shut down, mapped to its named replacement, so old settings keep working. */
const RETIRED_MODELS = { "gemini-3.1-flash-lite-preview": "gemini-3.1-flash-lite" };

/** @param {string} model */
const currentModel = (model) => RETIRED_MODELS[model] ?? model;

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
    problems.push(
      `APP_ORIGIN "${env.APP_ORIGIN}" must be an origin such as https://app.example.com`,
    );
  }

  const storageDriver = env.STORAGE_DRIVER ?? "local";
  if (!isTest && storageDriver === "r2") {
    for (const key of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"]) {
      if (!env[key]) problems.push(`${key} is required when STORAGE_DRIVER=r2`);
    }
  }

  const aiProvider = env.AI_PROVIDER;
  if (!isTest && (aiProvider === "openai" || aiProvider === "openrouter") && !env.AI_API_KEY) {
    problems.push(`AI_API_KEY is required when AI_PROVIDER=${aiProvider}`);
  }
  if (!isTest && aiProvider === "gemini" && !env.GEMINI_API_KEY && !env.AI_API_KEY) {
    problems.push("GEMINI_API_KEY (or AI_API_KEY) is required when AI_PROVIDER=gemini");
  }
  if (!isTest && aiProvider === "groq" && !env.GROQ_API_KEY && !env.AI_API_KEY) {
    problems.push("GROQ_API_KEY (or AI_API_KEY) is required when AI_PROVIDER=groq");
  }
  const aiBaseUrl =
    env.AI_BASE_URL ??
    (aiProvider === "openrouter"
      ? "https://openrouter.ai/api/v1"
      : aiProvider === "gemini"
        ? "https://generativelanguage.googleapis.com/v1beta/openai"
        : aiProvider === "groq"
          ? "https://api.groq.com/openai/v1"
          : "https://api.openai.com/v1");

  const mailProvider = env.MAIL_PROVIDER;
  if (!isTest && mailProvider === "brevo") {
    if (!env.BREVO_API_KEY) problems.push("BREVO_API_KEY is required when MAIL_PROVIDER=brevo");
    if (!env.MAIL_FROM_EMAIL) problems.push("MAIL_FROM_EMAIL is required when MAIL_PROVIDER=brevo");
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
    storageDriver,
    r2AccountId: env.R2_ACCOUNT_ID ?? null,
    r2AccessKeyId: env.R2_ACCESS_KEY_ID ?? null,
    r2SecretAccessKey: env.R2_SECRET_ACCESS_KEY ?? null,
    r2Bucket: env.R2_BUCKET ?? null,
    clamavHost: env.CLAMAV_HOST ?? null,
    clamavPort: env.CLAMAV_PORT,
    allowStructuralPdfScanOnly: env.ALLOW_STRUCTURAL_PDF_SCAN_ONLY,
    signedUrlTtlSeconds: env.SIGNED_URL_TTL_SECONDS,
    uploadTempDir: env.UPLOAD_TEMP_DIR ?? path.join(backendRoot, "uploads"),
    privateStorageDir: env.PRIVATE_STORAGE_DIR ?? path.join(backendRoot, "storage", "private"),
    aiProvider,
    aiApiKey: env.AI_API_KEY ?? null,
    geminiApiKey: env.GEMINI_API_KEY ?? null,
    embeddingApiKey: env.EMBEDDING_API_KEY ?? null,
    embeddingBaseUrl: env.EMBEDDING_BASE_URL ?? null,
    embeddingModel: env.EMBEDDING_MODEL ?? null,
    embeddingDimensions: env.EMBEDDING_DIMENSIONS,
    embeddingTimeoutMs: env.EMBEDDING_TIMEOUT_MS,
    groqApiKey: env.GROQ_API_KEY ?? null,
    aiModel: currentModel(env.AI_MODEL),
    aiModelSimple: currentModel(env.AI_MODEL_SIMPLE ?? env.AI_MODEL),
    aiModelProblem: currentModel(env.AI_MODEL_PROBLEM ?? env.AI_MODEL),
    aiModelIrac: currentModel(env.AI_MODEL_IRAC ?? env.AI_MODEL_PROBLEM ?? env.AI_MODEL),
    aiModelMoot:
      env.AI_MODEL_MOOT &&
      env.AI_MODEL_MOOT !== "gemini-3.5-flash" &&
      env.AI_MODEL_MOOT !== "gemini-2.5-flash"
        ? currentModel(env.AI_MODEL_MOOT)
        : "gemini-3.1-flash-lite",
    aiModelRouting: env.AI_MODEL_ROUTING !== "off",
    aiCriticModel: currentModel(env.AI_CRITIC_MODEL ?? env.AI_MODEL_PROBLEM ?? env.AI_MODEL),
    aiFallbackModels: env.AI_FALLBACK_MODELS
      ? env.AI_FALLBACK_MODELS.split(/[\s,]+/)
          .map((s) => currentModel(s.trim()))
          .filter(
            (s) =>
              Boolean(s) &&
              s !== "llama-3.3-70b-versatile" &&
              s !== "gemini-2.5-flash",
          )
      : aiProvider === "openrouter"
        ? ["openrouter/free"]
        : aiProvider === "gemini"
          ? [
              "gemini-3.1-flash-lite",
              "openai/gpt-oss-20b",
              "openai/gpt-oss-120b",
            ]
          : [],
    globalExternalAiDailyLimit: env.GLOBAL_EXTERNAL_AI_DAILY_LIMIT,
    intasendPublishableKey: env.INTASEND_PUBLISHABLE_KEY ?? null,
    intasendSecretKey: env.INTASEND_SECRET_KEY ?? null,
    intasendWebhookSecret: env.INTASEND_WEBHOOK_SECRET ?? null,
    intasendTestMode: env.INTASEND_TEST_MODE === "true",
    aiTimeoutMs: env.AI_TIMEOUT_MS,
    aiTimeoutSimpleMs: env.AI_TIMEOUT_SIMPLE_MS,
    aiTimeoutProblemMs: env.AI_TIMEOUT_PROBLEM_MS,
    aiTimeoutIracMs: env.AI_TIMEOUT_IRAC_MS,
    aiTimeoutMootMs: env.AI_TIMEOUT_MOOT_MS,
    aiTimeoutCriticMs: env.AI_TIMEOUT_CRITIC_MS,
    aiBaseUrl,
    mailProvider,
    brevoApiKey: env.BREVO_API_KEY ?? null,
    mailFromEmail: env.MAIL_FROM_EMAIL ?? null,
    mailFromName: env.MAIL_FROM_NAME,
    brevoApiUrl: env.BREVO_API_URL,
  };
}
