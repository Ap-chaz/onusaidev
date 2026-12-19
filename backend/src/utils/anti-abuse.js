/**
 * Zero-cost anti-multi-account helpers for Kenyan phone numbers,
 * email alias/dot normalization, and disposable email blocking.
 */

const KENYA_PHONE_RE = /^(?:\+?254|0)(?:7\d{8}|1\d{8})$/;

export const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "10minutemail.com",
  "guerrillamail.com",
  "guerrillamailblock.com",
  "yopmail.com",
  "trashmail.com",
]);

/**
 * Normalize a Kenyan mobile number (07..., 01..., 254..., +254...) to `+2547...` or `+2541...`.
 *
 * @param {string | null | undefined} raw
 * @returns {string | null}
 */
export function normalizeKenyanPhoneE164(raw) {
  const compact = String(raw ?? "").replace(/[\s\-()]/g, "");
  if (!KENYA_PHONE_RE.test(compact)) return null;
  if (compact.startsWith("+254")) return compact;
  if (compact.startsWith("254")) return `+${compact}`;
  return `+254${compact.slice(1)}`;
}

/**
 * Normalize email for uniqueness checks:
 * - lowercase & trim
 * - strip `+tag` on any domain
 * - strip dots in local part for gmail.com / googlemail.com
 *
 * @param {string} raw
 * @returns {string}
 */
export function normalizeEmailForUniqueness(raw) {
  const clean = String(raw ?? "")
    .trim()
    .toLowerCase();
  const at = clean.indexOf("@");
  if (at <= 0) return clean;
  let local = clean.slice(0, at);
  let domain = clean.slice(at + 1);
  if (domain === "googlemail.com") domain = "gmail.com";
  const plusIdx = local.indexOf("+");
  if (plusIdx !== -1) local = local.slice(0, plusIdx);
  if (domain === "gmail.com") {
    local = local.replace(/\./g, "");
  }
  return `${local}@${domain}`;
}

/**
 * @param {string} email
 * @returns {boolean}
 */
export function isDisposableEmailDomain(email) {
  const at = String(email ?? "")
    .trim()
    .toLowerCase()
    .lastIndexOf("@");
  if (at === -1) return false;
  const domain = email
    .slice(at + 1)
    .trim()
    .toLowerCase();
  return DISPOSABLE_EMAIL_DOMAINS.has(domain);
}
