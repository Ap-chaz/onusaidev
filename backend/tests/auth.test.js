import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";
import { encryptSecret, sha256Hex } from "../src/utils/crypto.js";
import { hashPassword } from "../src/utils/password.js";
import { generateTotpSecret, totpCode } from "../src/utils/totp.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({
  corsOrigins: ["http://localhost:3000"],
  loginMaxAttempts: 5,
});
const PASSWORD = "correct horse battery staple";

/** @param {Record<string, any>} overrides */
function userRow(overrides = {}) {
  return {
    id: randomUUID(),
    email: "student@onus.test",
    passwordHash: "",
    fullName: "Test Student",
    role: "STUDENT",
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    institutionId: null,
    studyLevel: "LLB_1",
    language: "EN",
    lowDataMode: false,
    subscriptionTier: "FREE",
    mfaEnabled: false,
    mfaSecret: null,
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    createdAt: new Date(),
    passwordChangedAt: null,
    ...overrides,
  };
}

/** @param {any[]} users */
function buildApp(users) {
  const repos = createFakeRepos({ users });
  const mailer = { send: vi.fn(async () => ({ delivered: true })) };
  const app = createApp({
    config,
    logger: silentLogger(),
    checkDatabase: async () => undefined,
    repos,
    mailer,
  });
  return { app, db: repos, mailer };
}

/** @param {import("express").Express} app */
async function signIn(app, email, password = PASSWORD) {
  const agent = request.agent(app);
  const issued = await agent.get("/api/auth/csrf");
  const response = await agent
    .post("/api/auth/login")
    .set("X-CSRF-Token", issued.body.csrfToken)
    .send({ email, password });
  return { agent, response };
}

/** Fresh CSRF token for the agent's current cookie. */
async function csrf(agent) {
  const issued = await agent.get("/api/auth/csrf");
  return issued.body.csrfToken;
}

/**
 * @param {ReturnType<typeof createFakeRepos>} db
 * @param {any} user
 */
function seedSession(db, user, { mfaVerified = true } = {}) {
  const raw = `test-session-${randomUUID()}`;
  db._tables.sessions.push({
    id: randomUUID(),
    userId: user.id,
    tokenHash: sha256Hex(raw),
    ipAddress: "127.0.0.1",
    userAgent: "vitest",
    createdAt: new Date(),
    lastUsedAt: new Date(),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    revokedAt: null,
    mfaVerifiedAt: mfaVerified ? new Date() : null,
  });
  return raw;
}

describe("registration", () => {
  it("creates a pending account with a hash, a token and an audit entry", async () => {
    const { app, db, mailer } = buildApp([]);
    const agent = request.agent(app);
    const token = await csrf(agent);

    const response = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", token)
      .send({
        email: "New.Student@Onus.test",
        fullName: "New Student",
        password: "a very long passphrase",
        phoneNumber: "0712345678",
      });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      email: "new.student@onus.test",
      role: "student",
      status: "pending",
      emailVerified: false,
    });
    expect(response.body.user.passwordHash).toBeUndefined();

    const stored = db._tables.users[0];
    expect(stored.passwordHash).not.toBe("a very long passphrase");
    expect(stored.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect(db._tables.verifyTokens).toHaveLength(1);
    expect(db._tables.auditLogs.at(-1).action).toBe("auth.register");
    expect(mailer.send).toHaveBeenCalledOnce();
  });

  it("refuses a duplicate email", async () => {
    const existing = userRow({ passwordHash: await hashPassword(PASSWORD) });
    const { app } = buildApp([existing]);
    const agent = request.agent(app);
    const token = await csrf(agent);

    const response = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", token)
      .send({
        email: existing.email,
        fullName: "Copy Cat",
        password: "another long passphrase",
        phoneNumber: "0712345679",
      });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe("CONFLICT");
  });
});

describe("login", () => {
  it("signs a student in with an opaque cookie session", async () => {
    const student = userRow({ passwordHash: await hashPassword(PASSWORD) });
    const { app, db } = buildApp([student]);

    const { response } = await signIn(app, student.email);

    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe("student");
    expect(response.body.mfa).toEqual({ required: false, enrolled: false });

    const cookies = response.headers["set-cookie"].join(";");
    expect(cookies).toMatch(/onus\.sid=/);
    expect(cookies).toMatch(/onus\.sid=[^;]+;.*HttpOnly/i);

    expect(db._tables.sessions).toHaveLength(1);
    expect(db._tables.sessions[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(db._tables.auditLogs.at(-1)).toMatchObject({
      action: "auth.login",
      outcome: "SUCCESS",
    });
  });

  it("gives one generic answer for a wrong password and counts the failure", async () => {
    const student = userRow({ passwordHash: await hashPassword(PASSWORD) });
    const { app, db } = buildApp([student]);

    const { response } = await signIn(app, student.email, "not the right password");

    expect(response.status).toBe(401);
    expect(response.body.message).toBe("Email or password is not correct.");
    expect(db._tables.users[0].failedLoginCount).toBe(1);
    expect(db._tables.sessions).toHaveLength(0);
    expect(db._tables.auditLogs.at(-1).outcome).toBe("FAILURE");
  });

  it("locks the account after five failures, even for the right password", async () => {
    const student = userRow({ passwordHash: await hashPassword(PASSWORD) });
    const { app } = buildApp([student]);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const { response } = await signIn(app, student.email, `wrong-password-${attempt}`);
      expect(response.status).toBe(401);
    }

    const { response } = await signIn(app, student.email, PASSWORD);
    expect(response.status).toBe(429);
    expect(response.body.code).toBe("ACCOUNT_LOCKED");
  });

  it("refuses a suspended account even with the right password", async () => {
    const student = userRow({ passwordHash: await hashPassword(PASSWORD), status: "SUSPENDED" });
    const { app } = buildApp([student]);

    const { response } = await signIn(app, student.email);

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("FORBIDDEN");
  });
});

describe("permission matrix", () => {
  async function seedRoles() {
    const passwordHash = await hashPassword(PASSWORD);
    const student = userRow({ email: "student@onus.test", passwordHash });
    const lecturer = userRow({
      email: "lecturer@onus.test",
      passwordHash,
      role: "LECTURER",
      fullName: "Test Lecturer",
    });
    const admin = userRow({
      email: "admin@onus.test",
      passwordHash,
      role: "ADMIN",
      fullName: "Test Admin",
      mfaEnabled: true,
      mfaSecret: encryptSecret(generateTotpSecret(), config.sessionSecret),
    });
    const { app, db } = buildApp([student, lecturer, admin]);
    return { app, db, student, lecturer, admin };
  }

  it("rejects a request with no session", async () => {
    const { app } = await seedRoles();
    const response = await request(app).get("/api/admin/users");

    expect(response.status).toBe(401);
    expect(response.body.code).toBe("UNAUTHORIZED");
  });

  it("rejects a student and a lecturer on an admin route", async () => {
    const { app, db, student, lecturer } = await seedRoles();

    for (const user of [student, lecturer]) {
      const response = await request(app)
        .get("/api/admin/users")
        .set("Cookie", `onus.sid=${seedSession(db, user)}`);
      expect(response.status).toBe(403);
      expect(response.body.code).toBe("FORBIDDEN");
    }
  });

  it("blocks an admin session that has not passed MFA", async () => {
    const { app, db, admin } = await seedRoles();
    const response = await request(app)
      .get("/api/admin/users")
      .set("Cookie", `onus.sid=${seedSession(db, admin, { mfaVerified: false })}`);

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("MFA_REQUIRED");
  });

  it("allows an MFA-verified admin", async () => {
    const { app, db, admin } = await seedRoles();
    const response = await request(app)
      .get("/api/admin/users")
      .set("Cookie", `onus.sid=${seedSession(db, admin)}`);

    expect(response.status).toBe(200);
    expect(response.body.meta).toMatchObject({ page: 1, pageSize: 20, total: 3 });
    expect(response.body.data).toHaveLength(3);
    expect(response.body.data[0].passwordHash).toBeUndefined();
  });

  it("lets a student read and update only their own profile", async () => {
    const { app, db, student } = await seedRoles();
    const session = seedSession(db, student);
    const me = await request(app).get("/api/auth/me").set("Cookie", `onus.sid=${session}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(student.email);

    const issued = await request(app).get("/api/auth/csrf").set("Cookie", `onus.sid=${session}`);
    const response = await request(app)
      .patch("/api/me")
      .set("Cookie", `onus.sid=${session}; onus.csrf=${issued.body.csrfToken}`)
      .set("X-CSRF-Token", issued.body.csrfToken)
      .send({ fullName: "Renamed Student" });

    expect(response.status).toBe(200);
    expect(response.body.user.fullName).toBe("Renamed Student");
  });

  it("rejects an unknown user field on the profile update", async () => {
    const { app, db, student } = await seedRoles();
    const session = seedSession(db, student);
    const issued = await request(app).get("/api/auth/csrf").set("Cookie", `onus.sid=${session}`);

    const response = await request(app)
      .patch("/api/me")
      .set("Cookie", `onus.sid=${session}; onus.csrf=${issued.body.csrfToken}`)
      .set("X-CSRF-Token", issued.body.csrfToken)
      .send({ role: "ADMIN" });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe("VALIDATION_ERROR");
  });
});

describe("admin MFA", () => {
  it("holds an admin at the second step until the TOTP code is correct", async () => {
    const secret = generateTotpSecret();
    const admin = userRow({
      email: "admin@onus.test",
      passwordHash: await hashPassword(PASSWORD),
      role: "ADMIN",
      mfaEnabled: true,
      mfaSecret: encryptSecret(secret, config.sessionSecret),
    });
    const { app } = buildApp([admin]);

    const { agent, response } = await signIn(app, admin.email);
    expect(response.status).toBe(200);
    expect(response.body.mfa).toEqual({ required: true, enrolled: true });

    const pendingMe = await agent.get("/api/auth/me");
    expect(pendingMe.body.session.mfaPending).toBe(true);
    expect((await agent.get("/api/admin/users")).status).toBe(403);

    const wrongToken = await csrf(agent);
    const wrong = await agent
      .post("/api/auth/mfa/verify")
      .set("X-CSRF-Token", wrongToken)
      .send({ code: "000000" });
    expect(wrong.status).toBe(401);

    const rightToken = await csrf(agent);
    const right = await agent
      .post("/api/auth/mfa/verify")
      .set("X-CSRF-Token", rightToken)
      .send({ code: totpCode(secret) });
    expect(right.status).toBe(200);

    const allowed = await agent.get("/api/admin/users");
    expect(allowed.status).toBe(200);
  });

  it("enrols an admin and later accepts a recovery code", async () => {
    const admin = userRow({
      email: "admin@onus.test",
      passwordHash: await hashPassword(PASSWORD),
      role: "ADMIN",
    });
    const { app, db } = buildApp([admin]);

    const { agent, response } = await signIn(app, admin.email);
    expect(response.body.mfa).toEqual({ required: true, enrolled: false });

    const setupToken = await csrf(agent);
    const setup = await agent
      .post("/api/auth/mfa/setup")
      .set("X-CSRF-Token", setupToken);
    expect(setup.status).toBe(200);
    expect(setup.body.secret).toMatch(/^[A-Z2-7]+$/);
    expect(setup.body.otpauthUrl.startsWith("otpauth://totp/")).toBe(true);

    const enableToken = await csrf(agent);
    const enable = await agent
      .post("/api/auth/mfa/enable")
      .set("X-CSRF-Token", enableToken)
      .send({ code: totpCode(setup.body.secret) });
    expect(enable.status).toBe(200);
    expect(enable.body.recoveryCodes).toHaveLength(10);
    expect(db._tables.recoveryCodes).toHaveLength(10);

    const verifyToken = await csrf(agent);
    const verified = await agent
      .post("/api/auth/mfa/verify")
      .set("X-CSRF-Token", verifyToken)
      .send({ code: totpCode(setup.body.secret) });
    expect(verified.status).toBe(200);
    expect((await agent.get("/api/admin/users")).status).toBe(200);

    const logoutToken = await csrf(agent);
    const logout = await agent
      .post("/api/auth/logout")
      .set("X-CSRF-Token", logoutToken);
    expect(logout.status).toBe(200);

    const second = await signIn(app, admin.email);
    const recoveryToken = await csrf(second.agent);
    const recovery = await second.agent
      .post("/api/auth/mfa/verify")
      .set("X-CSRF-Token", recoveryToken)
      .send({ code: enable.body.recoveryCodes[0] });
    expect(recovery.status).toBe(200);
    expect(db._tables.auditLogs.at(-1).detail).toBe("Recovery code used");

    // A used code must not work twice.
    const reusedToken = await csrf(second.agent);
    const reused = await second.agent
      .post("/api/auth/mfa/verify")
      .set("X-CSRF-Token", reusedToken)
      .send({ code: enable.body.recoveryCodes[0] });
    expect(reused.status).toBe(401);
    expect(db._tables.recoveryCodes.filter((row) => row.usedAt).length).toBe(1);
  });

  it("lets an admin update another user but not remove their own admin role", async () => {
    const passwordHash = await hashPassword(PASSWORD);
    const admin = userRow({ email: "admin@onus.test", passwordHash, role: "ADMIN" });
    const student = userRow({ email: "student@onus.test", passwordHash });
    const { app, db } = buildApp([admin, student]);
    const session = seedSession(db, admin);
    const issued = await request(app).get("/api/auth/csrf").set("Cookie", `onus.sid=${session}`);
    const cookie = `onus.sid=${session}; onus.csrf=${issued.body.csrfToken}`;
    const token = issued.body.csrfToken;

    const promote = await request(app)
      .patch(`/api/admin/users/${student.id}`)
      .set("Cookie", cookie)
      .set("X-CSRF-Token", token)
      .send({ role: "LECTURER" });
    expect(promote.status).toBe(200);
    expect(promote.body.user.role).toBe("lecturer");

    const demoteSelf = await request(app)
      .patch(`/api/admin/users/${admin.id}`)
      .set("Cookie", cookie)
      .set("X-CSRF-Token", token)
      .send({ role: "STUDENT" });
    expect(demoteSelf.status).toBe(400);

    const audit = await request(app)
      .get("/api/admin/audit")
      .set("Cookie", cookie);
    expect(audit.status).toBe(200);
    expect(audit.body.data[0].action).toBe("admin.user_update");
  });

  it("verifies email with a 6-digit OTP sent at signup and rejects wrong codes", async () => {
    const { app, mailer } = buildApp([]);
    const csrfRes = await request(app).get("/api/auth/csrf");
    const csrfCookie = csrfRes.headers["set-cookie"][0].split(";")[0];
    const csrfToken = csrfRes.body.csrfToken;

    const reg = await request(app)
      .post("/api/auth/register")
      .set("Cookie", csrfCookie)
      .set("X-CSRF-Token", csrfToken)
      .send({
        email: "otp.student@jkuat.ac.ke",
        fullName: "OTP Student",
        password: PASSWORD,
        phoneNumber: "0722345678",
        studyLevel: "LLB_1",
      });
    expect(reg.status).toBe(201);
    expect(reg.body.user.emailVerified).toBe(false);

    const sentMail = mailer.send.mock.calls[0][0];
    const match = sentMail.text.match(/\b(\d{6})\b/);
    expect(match).not.toBeNull();
    const otp = match[1];

    const bad = await request(app)
      .post("/api/auth/verify-email")
      .set("Cookie", csrfCookie)
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "otp.student@jkuat.ac.ke", otp: "000000" });
    expect(bad.status).toBe(400);

    const ok = await request(app)
      .post("/api/auth/verify-email")
      .set("Cookie", csrfCookie)
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "otp.student@jkuat.ac.ke", otp });
    expect(ok.status).toBe(200);
    expect(ok.body.user.emailVerified).toBe(true);
    expect(ok.body.user.status).toBe("active");
  });
});
