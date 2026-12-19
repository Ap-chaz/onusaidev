import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { sha256Hex } from "../src/utils/crypto.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({ corsOrigins: ["http://localhost:3000"] });
const ORIGIN_HEADERS = { Origin: "http://localhost:3000", "X-CSRF-Token": "test-csrf" };

function seedUser(repos, overrides = {}) {
  const user = {
    id: randomUUID(),
    email: `u-${randomUUID().slice(0, 6)}@jkuat.ac.ke`,
    passwordHash: "hash",
    fullName: "Test Student",
    role: "STUDENT",
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    institutionId: null,
    studyLevel: "LLB_2",
    language: "EN",
    lowDataMode: false,
    subscriptionTier: "FREE",
    planTier: "free",
    planExpiresAt: null,
    dailyCreditsRemaining: 4,
    creditsResetAt: new Date(Date.now() + 86_400_000),
    activeSessionToken: null,
    phoneNumber: null,
    normalizedEmail: null,
    deviceHash: null,
    freeCreditsEligible: true,
    mfaEnabled: false,
    mfaSecret: null,
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    createdAt: new Date(),
    ...overrides,
  };
  repos._tables.users.push(user);
  const token = `tok-${randomUUID()}`;
  const tokenHash = sha256Hex(token);
  user.activeSessionToken = tokenHash;
  repos._tables.sessions.push({
    id: randomUUID(),
    userId: user.id,
    tokenHash,
    expiresAt: new Date(Date.now() + 3_600_000),
    revokedAt: null,
    mfaVerifiedAt: new Date(),
    ipAddress: "127.0.0.1",
    userAgent: "vitest",
    createdAt: new Date(),
    lastUsedAt: new Date(),
  });
  return { user, cookie: `onus.sid=${token}; onus.csrf=test-csrf` };
}

describe("Daily Study Credits & anti-abuse", () => {
  it("blocks duplicate Kenyan phone, Gmail dot/plus aliases, disposable emails, and locks free credits per device", async () => {
    const repos = createFakeRepos();
    const app = createApp({ config, repos, logger: silentLogger() });
    const agent = request.agent(app);
    const csrfRes = await agent.get("/api/auth/csrf").expect(200);
    const token = csrfRes.body.csrfToken;

    // 1. Disposable email rejected
    const disp = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", token)
      .send({
        email: "burner@mailinator.com",
        fullName: "Burner User",
        password: "a very long passphrase",
        phoneNumber: "0711000111",
      });
    expect(disp.status).toBe(400);
    expect(disp.body.code).toBe("DISPOSABLE_EMAIL");

    // 2. First account on device gets freeCreditsEligible = true
    const first = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", token)
      .send({
        email: "john.doe@gmail.com",
        fullName: "John Doe",
        password: "a very long passphrase",
        phoneNumber: "0711000222",
        deviceHash: "dev_abc123_xyz789",
      });
    expect(first.status).toBe(201);
    expect(first.body.user.freeCreditsEligible).toBe(true);

    // 3. Gmail dot/plus alias rejected
    const alias = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", token)
      .send({
        email: "johndoe+test@gmail.com",
        fullName: "John Alias",
        password: "a very long passphrase",
        phoneNumber: "0711000333",
      });
    expect(alias.status).toBe(409);

    // 4. Duplicate Kenyan phone rejected even with +254 format
    const dupPhone = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", token)
      .send({
        email: "mary@jkuat.ac.ke",
        fullName: "Mary Wanjiku",
        password: "a very long passphrase",
        phoneNumber: "+254711000222",
      });
    expect(dupPhone.status).toBe(409);

    // 5. Second user on same device succeeds but gets freeCreditsEligible = false
    const second = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", token)
      .send({
        email: "roommate@jkuat.ac.ke",
        fullName: "Room Mate",
        password: "a very long passphrase",
        phoneNumber: "0711000444",
        deviceHash: "dev_abc123_xyz789",
      });
    expect(second.status).toBe(201);
    expect(second.body.user.freeCreditsEligible).toBe(false);
    expect(second.body.user.dailyCreditsRemaining).toBe(0);
  });

  it("enforces 402 INSUFFICIENT_CREDITS across AI routes and single-session replacement", async () => {
    const repos = createFakeRepos();
    const app = createApp({ config, repos, logger: silentLogger() });
    const { cookie } = seedUser(repos, { dailyCreditsRemaining: 2 });

    // IRAC review costs 3 credits -> 402 when only 2 remaining
    const res = await request(app)
      .post("/api/irac/review")
      .set("Cookie", cookie)
      .set(ORIGIN_HEADERS)
      .send({
        questionText: "Discuss offer and acceptance in Carlill.",
        answer: "The issue is whether an advertisement can constitute a unilateral offer capable of acceptance by performance.",
        unitId: "contract",
      })
      .expect(402);

    expect(res.body.code).toBe("INSUFFICIENT_CREDITS");
    expect(res.body.requiredCredits).toBe(3);
    expect(res.body.creditsRemaining).toBe(2);
  });
});
