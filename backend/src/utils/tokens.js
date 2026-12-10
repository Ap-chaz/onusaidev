import { randomBytes, randomInt } from "node:crypto";

/**
 * 256-bit opaque token for session ids, reset links and verification links.
 * URL-safe so it can travel in a cookie or a link without escaping.
 *
 * @returns {string}
 */
export function newOpaqueToken() {
  return randomBytes(32).toString("base64url");
}

/**
 * Ten-character recovery code, shown once as xxxxx-xxxxx.
 *
 * @returns {string}
 */
export function newRecoveryCode() {
  const raw = randomBytes(5).toString("hex");
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

/**
 * Users type recovery codes with or without the dash and in any case.
 *
 * @param {string} code
 * @returns {string}
 */
export function normalizeRecoveryCode(code) {
  return code.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Six-digit numeric OTP for email verification.
 *
 * @returns {string}
 */
export function newOtpCode() {
  return String(randomInt(100_000, 1_000_000));
}
