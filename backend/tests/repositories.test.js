import { describe, expect, it } from "vitest";

import { createAuditRepository } from "../src/repositories/audit.repository.js";
import { createSessionRepository } from "../src/repositories/session.repository.js";
import { createUserRepository } from "../src/repositories/user.repository.js";

/**
 * Records the SQL and parameters, then returns the rows the caller wants.
 *
 * @param {any[]} [rows]
 */
function capturePool(rows = []) {
  const calls = [];
  return {
    calls,
    async execute(sql, params) {
      calls.push({ sql, params });
      return [rows];
    },
  };
}

describe("user repository", () => {
  it("looks users up by parameter, never by string concatenation", async () => {
    const pool = capturePool([{ id: "u1", email: "a@b.test" }]);
    const repo = createUserRepository(pool);

    const user = await repo.findByEmail("a@b.test");

    expect(pool.calls[0].sql).toBe("SELECT * FROM users WHERE email = ? LIMIT 1");
    expect(pool.calls[0].params).toEqual(["a@b.test"]);
    expect(user.email).toBe("a@b.test");
  });

  it("maps snake_case columns to camelCase and booleans", async () => {
    const pool = capturePool([
      {
        id: "u1",
        email: "a@b.test",
        password_hash: "hash",
        full_name: "A B",
        role: "ADMIN",
        status: "ACTIVE",
        language: "EN",
        subscription_tier: "FREE",
        low_data_mode: 1,
        mfa_enabled: 1,
        failed_login_count: 2,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ]);
    const user = await createUserRepository(pool).findById("u1");

    expect(user).toMatchObject({
      passwordHash: "hash",
      fullName: "A B",
      lowDataMode: true,
      mfaEnabled: true,
      failedLoginCount: 2,
    });
  });

  it("updates only allowlisted columns and ignores unknown keys", async () => {
    const pool = capturePool([{ id: "u1" }]);
    const repo = createUserRepository(pool);

    await repo.update("u1", { mfaEnabled: true, fullName: "New Name", role: undefined, evil: "x" });

    const update = pool.calls[0];
    expect(update.sql).toMatch(/^UPDATE users SET /);
    expect(update.sql).toContain("mfa_enabled = ?");
    expect(update.sql).toContain("full_name = ?");
    expect(update.sql).not.toContain("evil");
    expect(update.sql).not.toContain("role = ?");
    expect(update.params).toEqual(["New Name", 1, "u1"]);
  });

  it("builds list filters with placeholders and clamped pagination", async () => {
    const pool = capturePool([]);
    await createUserRepository(pool).list({ page: 2, pageSize: 10, role: "ADMIN", q: "onus" });

    const call = pool.calls[0];
    expect(call.sql).toMatch(/WHERE role = \? AND email LIKE \?/);
    expect(call.sql).toMatch(/LIMIT 10 OFFSET 10/);
    expect(call.params).toEqual(["ADMIN", "%onus%"]);
  });
});

describe("session repository", () => {
  it("revokes every open session for one user", async () => {
    const pool = capturePool([]);
    const at = new Date();
    await createSessionRepository(pool).revokeAllForUser("u1", at);

    expect(pool.calls[0].sql).toBe(
      "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL",
    );
    expect(pool.calls[0].params).toEqual([at, "u1"]);
  });

  it("finds a session by its token digest", async () => {
    const pool = capturePool([{ id: "s1", user_id: "u1", token_hash: "abc" }]);
    const session = await createSessionRepository(pool).findByTokenHash("abc");

    expect(pool.calls[0].sql).toContain("WHERE token_hash = ?");
    expect(session.userId).toBe("u1");
  });
});

describe("audit repository", () => {
  it("writes every audit field as a parameter", async () => {
    const pool = capturePool([]);
    await createAuditRepository(pool).record({
      actorId: null,
      actorLabel: "admin@onus.test",
      action: "auth.login",
      targetType: "user",
      targetId: null,
      detail: "Signed in",
      outcome: "SUCCESS",
      ipAddress: "127.0.0.1",
      userAgent: "vitest",
      requestId: "req-1",
    });

    expect(pool.calls[0].sql).toContain("INSERT INTO audit_logs");
    expect(pool.calls[0].sql).toContain("VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    expect(pool.calls[0].params).toEqual([
      null,
      "admin@onus.test",
      "auth.login",
      "user",
      null,
      "Signed in",
      "SUCCESS",
      "127.0.0.1",
      "vitest",
      "req-1",
    ]);
  });
});
