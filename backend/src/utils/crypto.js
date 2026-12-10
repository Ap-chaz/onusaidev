import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * SHA-256 in hex. Used for opaque tokens: the database stores only this digest.
 *
 * @param {string} value
 * @returns {string}
 */
export function sha256Hex(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Derive a 256-bit key from the session secret.
 *
 * @param {string} secret
 * @returns {Buffer}
 */
function keyFromSecret(secret) {
  return createHash("sha256").update(secret, "utf8").digest();
}

/**
 * Encrypt a small secret (the TOTP seed) with AES-256-GCM.
 * Format: v1.<iv>.<authTag>.<ciphertext>, each part base64url.
 *
 * @param {string} plaintext
 * @param {string} secret
 * @returns {string}
 */
export function encryptSecret(plaintext, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFromSecret(secret), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/**
 * @param {string} payload
 * @param {string} secret
 * @returns {string}
 */
export function decryptSecret(payload, secret) {
  const [version, ivPart, tagPart, dataPart] = String(payload).split(".");
  if (version !== "v1" || !ivPart || !tagPart) {
    throw new Error("Unsupported encrypted secret format.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    keyFromSecret(secret),
    Buffer.from(ivPart, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataPart ?? "", "base64url")),
    decipher.final(),
  ]);
  return plain.toString("utf8");
}

/**
 * Constant-time string comparison. Length differences fail without a comparison.
 *
 * @param {string} left
 * @param {string} right
 * @returns {boolean}
 */
export function safeEqual(left, right) {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
