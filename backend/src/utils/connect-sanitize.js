/**
 * Onus Connect text safety. Posts, replies, bios and peer feedback must not carry links or
 * contact details: Connect has no direct messages by design, and stripping contact details
 * stops students (including minors) from being pulled into off-platform conversations.
 */

const PLACEHOLDER = "[removed]";

/** URLs with a scheme, or starting with www. */
const URL_RE = /\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"')\]]+/gi;
/** Email addresses. */
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
/** Bare domains such as example.com, foo.co.ke, t.me/x, wa.me/2547... */
const DOMAIN_RE =
  /\b[a-z0-9][a-z0-9-]{0,62}(?:\.[a-z0-9-]{1,63})*\.(?:com|net|org|io|me|co|ke|info|biz|app|dev|link|ly|gg|tv|xyz|site|online|africa|edu|ac\.ke|co\.ke|or\.ke|go\.ke)(?:\/[^\s]*)?\b/gi;
/** Kenyan and international phone numbers: +254 7xx, 07xx xxx xxx, 01xx..., 2547xxxxxxxx. */
const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
/** Social handles: @name (not part of an email, which is stripped first). */
const HANDLE_RE = /(^|[\s(])@[A-Za-z0-9_.]{2,30}\b/g;
/** Spelled-out platform invitations. */
const PLATFORM_RE =
  /\b(?:whats\s?app|telegram|instagram|insta|snapchat|tiktok|signal|dm me|inbox me|text me|call me)\b/gi;

/**
 * Remove links and contact details. Returns the cleaned text and how many pieces were removed,
 * so callers can tell the author.
 *
 * @param {string} input
 * @returns {{ text: string, removed: number }}
 */
export function stripContactDetails(input) {
  let removed = 0;
  const count = () => {
    removed += 1;
    return PLACEHOLDER;
  };
  let text = String(input ?? "");
  text = text.replace(URL_RE, count);
  text = text.replace(EMAIL_RE, count);
  text = text.replace(DOMAIN_RE, (match) => {
    // Keep legal citations like "s. 2" or "Cap. 23" (no TLD) and decimals; only real domains match.
    return count(match);
  });
  text = text.replace(PHONE_RE, (match) => {
    const digits = match.replace(/\D/g, "");
    // Years ([2010] eKLR), section numbers and page ranges are short; phone numbers are 9+ digits.
    if (digits.length < 9) return match;
    return count();
  });
  text = text.replace(HANDLE_RE, (_m, lead) => {
    removed += 1;
    return `${lead}${PLACEHOLDER}`;
  });
  text = text.replace(PLATFORM_RE, count);
  text = text.replace(/[ \t]{2,}/g, " ").trim();
  return { text, removed };
}
