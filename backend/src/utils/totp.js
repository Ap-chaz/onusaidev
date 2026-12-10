import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/**
 * RFC 4648 base32, the format authenticator apps accept.
 *
 * @param {Buffer} buffer
 * @returns {string}
 */
export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

/**
 * @param {string} input
 * @returns {Buffer}
 */
export function base32Decode(input) {
  const clean = input.toUpperCase().replace(/=+$/, "").replace(/\s/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) throw new Error("Invalid base32 input.");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * 160-bit seed, the usual size for authenticator apps.
 *
 * @returns {string}
 */
export function generateTotpSecret() {
  return base32Encode(randomBytes(20));
}

/**
 * RFC 4226 HOTP value.
 *
 * @param {Buffer} key
 * @param {number} counter
 * @param {number} digits
 * @returns {string}
 */
function hotp(key, counter, digits) {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", key).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, "0");
}

/**
 * @param {string} secret base32 seed
 * @param {{ at?: number, step?: number, digits?: number }} [options]
 * @returns {string}
 */
export function totpCode(secret, options = {}) {
  const { at = Date.now(), step = 30, digits = 6 } = options;
  const counter = Math.floor(at / 1000 / step);
  return hotp(base32Decode(secret), counter, digits);
}

/**
 * Accept the current step and one step either side, to allow clock drift.
 *
 * @param {string} secret base32 seed
 * @param {string} code
 * @param {{ at?: number, step?: number, digits?: number, window?: number }} [options]
 * @returns {boolean}
 */
export function verifyTotp(secret, code, options = {}) {
  const { at = Date.now(), step = 30, digits = 6, window = 1 } = options;
  const clean = String(code).replace(/\D/g, "");
  if (clean.length !== digits) return false;

  const counter = Math.floor(at / 1000 / step);
  let key;
  try {
    key = base32Decode(secret);
  } catch {
    return false;
  }

  for (let offset = -window; offset <= window; offset += 1) {
    const expected = hotp(key, counter + offset, digits);
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(clean, "utf8");
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}

/**
 * The otpauth:// URL an authenticator app scans or imports.
 *
 * @param {{ secret: string, accountName: string, issuer?: string }} input
 * @returns {string}
 */
export function otpauthUrl({ secret, accountName, issuer = "Onus AI" }) {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}
