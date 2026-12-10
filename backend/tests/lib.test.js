import { describe, expect, it } from "vitest";

import { decryptSecret, encryptSecret, safeEqual, sha256Hex } from "../src/utils/crypto.js";
import { hashPassword, needsRehash, verifyPassword } from "../src/utils/password.js";
import {
  base32Decode,
  base32Encode,
  generateTotpSecret,
  otpauthUrl,
  totpCode,
  verifyTotp,
} from "../src/utils/totp.js";
import { newOpaqueToken, newRecoveryCode, normalizeRecoveryCode } from "../src/utils/tokens.js";

describe("password hashing", () => {
  it("hashes with Argon2id and verifies the right password", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(hash, "correct horse battery staple")).toBe(true);
    expect(await verifyPassword(hash, "wrong password value")).toBe(false);
    expect(needsRehash(hash)).toBe(false);
  });

  it("treats a malformed hash as a failed login, not a crash", async () => {
    expect(await verifyPassword("not-a-hash", "anything")).toBe(false);
  });
});

describe("opaque tokens", () => {
  it("makes unique url-safe tokens and stable digests", () => {
    const first = newOpaqueToken();
    const second = newOpaqueToken();
    expect(first).not.toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(sha256Hex(first)).toMatch(/^[0-9a-f]{64}$/);
    expect(sha256Hex(first)).toBe(sha256Hex(first));
  });

  it("formats recovery codes and normalises typed input", () => {
    const code = newRecoveryCode();
    expect(code).toMatch(/^[0-9a-f]{5}-[0-9a-f]{5}$/);
    expect(normalizeRecoveryCode(code.toUpperCase())).toBe(code.replace("-", ""));
  });
});

describe("secret encryption", () => {
  it("round-trips a TOTP secret and rejects tampering", () => {
    const secret = "SESSION-SECRET-0123456789abcdef";
    const sealed = encryptSecret("JBSWY3DPEHPK3PXP", secret);
    expect(sealed).not.toContain("JBSWY3DPEHPK3PXP");
    expect(decryptSecret(sealed, secret)).toBe("JBSWY3DPEHPK3PXP");

    const parts = sealed.split(".");
    parts[3] = `${parts[3].slice(0, -2)}AA`;
    expect(() => decryptSecret(parts.join("."), secret)).toThrow();
    expect(() => decryptSecret(sealed, "another-secret")).toThrow();
  });

  it("compares strings in constant time", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("TOTP", () => {
  it("encodes and decodes base32", () => {
    const buffer = Buffer.from("hello world");
    expect(base32Decode(base32Encode(buffer)).equals(buffer)).toBe(true);
  });

  it("matches the RFC 6238 vector for SHA-1 at 59 seconds", () => {
    // Seed "12345678901234567890" is GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ.
    const code = totpCode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", { at: 59_000 });
    expect(code).toBe("287082");
  });

  it("accepts the current step and one step of clock drift", () => {
    const secret = generateTotpSecret();
    const at = 1_700_000_000_000;
    const code = totpCode(secret, { at });

    expect(verifyTotp(secret, code, { at })).toBe(true);
    expect(verifyTotp(secret, code, { at: at + 30_000 })).toBe(true);
    expect(verifyTotp(secret, code, { at: at + 120_000 })).toBe(false);
    expect(verifyTotp(secret, "000000", { at })).toBe(false);
    expect(verifyTotp(secret, "12", { at })).toBe(false);
  });

  it("builds an otpauth URL an authenticator app accepts", () => {
    const url = otpauthUrl({ secret: "JBSWY3DPEHPK3PXP", accountName: "admin@onus.test" });
    expect(url.startsWith("otpauth://totp/Onus%20AI%3Aadmin%40onus.test?")).toBe(true);
    expect(url).toContain("secret=JBSWY3DPEHPK3PXP");
    expect(url).toContain("issuer=Onus+AI");
  });
});
