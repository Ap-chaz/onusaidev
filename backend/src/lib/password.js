import argon2 from "argon2";

/**
 * Argon2id parameters. OWASP baseline (19 MiB, t=2, p=1), recorded inside the hash
 * string so a later change can be detected and the hash upgraded on next login.
 */
export const PASSWORD_OPTIONS = Object.freeze({
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
});

/**
 * @param {string} password
 * @returns {Promise<string>}
 */
export function hashPassword(password) {
  return argon2.hash(password, PASSWORD_OPTIONS);
}

/**
 * @param {string} hash
 * @param {string} password
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(hash, password) {
  try {
    return await argon2.verify(hash, password);
  } catch {
    // A malformed hash must read as "wrong password", never as a crash.
    return false;
  }
}

/**
 * @param {string} hash
 * @returns {boolean}
 */
export function needsRehash(hash) {
  try {
    return argon2.needsRehash(hash, PASSWORD_OPTIONS);
  } catch {
    return true;
  }
}
