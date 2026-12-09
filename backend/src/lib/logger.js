import pino from "pino";

/** Paths that must never appear in a log line, even at debug level. */
const redactPaths = [
  "req.headers.cookie",
  "req.headers.authorization",
  "req.headers['x-csrf-token']",
  "res.headers['set-cookie']",
  "password",
  "newPassword",
  "currentPassword",
  "token",
  "refreshToken",
  "recoveryCode",
  "totp",
  "secret",
  "databaseUrl",
];

/**
 * Create the process logger. Secrets are redacted and development output is readable.
 *
 * @param {import("../config/env.js").AppConfig} config
 * @returns {import("pino").Logger}
 */
export function createLogger(config) {
  const pretty =
    config.nodeEnv === "development" && config.logLevel !== "silent"
      ? {
          transport: {
            target: "pino-pretty",
            options: { colorize: true, translateTime: "SYS:standard", ignore: "pid,hostname" },
          },
        }
      : {};

  return pino({
    level: config.logLevel,
    base: { service: "onus-backend", env: config.nodeEnv },
    redact: { paths: redactPaths, censor: "[redacted]" },
    ...pretty,
  });
}
