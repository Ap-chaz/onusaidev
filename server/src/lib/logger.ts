import pino, { type Logger } from "pino";

import type { AppConfig } from "../config/env.js";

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

export function createLogger(config: AppConfig): Logger {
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
