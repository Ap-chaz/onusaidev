import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { sha256Hex } from "../src/utils/crypto.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({ corsOrigins: ["http://localhost:3000"] });
const ORIGIN_HEADERS = { Origin: "http://localhost:3000", "X-CSRF-Token": "test-csrf" };

function seedSession(repos, user) {
  const token = `sess-${randomUUID()}`;
  repos._tables.sessions.push({
    id: randomUUID(),
    userId: user.id,
    tokenHash: sha256Hex(token),
    mfaVerifiedAt: new Date(),
    expiresAt: new Date(Date.now() + 3600_000),
    revokedAt: null,
    ipAddress: "127.0.0.1",
    userAgent: "vitest",
    createdAt: new Date(),
    lastUsedAt: new Date(),
  });
  return `${config.sessionCookieName}=${token}; ${config.csrfCookieName}=test-csrf`;
}

async function build() {
  const student = {
    id: "student-bill-1",
    fullName: "Wanjiku Kamau",
    email: "wanjiku@students.ku.ac.ke",
    role: "STUDENT",
    studyLevel: "LLB_1",
    subscriptionTier: "FREE",
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    mfaEnabled: false,
  };
  const repos = createFakeRepos({ users: [student] });
  const app = createApp({
    config,
    logger: silentLogger(),
    checkDatabase: async () => undefined,
    repos,
  });
  return { app, repos, student };
}

describe("Billing, Pricing Plans & Daily Quota", () => {
  it("lists pricing plans and enforces Kenyan phone validation on STK checkout", async () => {
    const { app, repos, student } = await build();
    const cookies = seedSession(repos, student);

    const plans = await request(app).get("/api/billing/plans").expect(200);
    expect(plans.body.data).toHaveLength(5);
    expect(plans.body.data[0].id).toBe("free");
    expect(plans.body.data.map((p) => p.id)).toContain("topup_15");

    const sub = await request(app)
      .get("/api/billing/subscription")
      .set("Cookie", cookies)
      .expect(200);
    expect(sub.body.data.tier).toBe("free");
    expect(sub.body.data.dailyLimit).toBe(4);
    expect(sub.body.data.remainingToday).toBe(4);

    // Invalid Kenyan phone rejected
    await request(app)
      .post("/api/billing/mpesa/stk")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ phone: "12345", plan: "exam_pass", billingCycle: "monthly" })
      .expect(400);

    // Valid Kenyan phone creates a pending transaction (never fake-confirmed)
    const stk = await request(app)
      .post("/api/billing/mpesa/stk")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ phone: "0712 345 678", plan: "exam_pass", billingCycle: "monthly" })
      .expect(201);
    expect(stk.body.data.state).toBe("pending");
    expect(stk.body.data.amountKes).toBe(149);

    const status = await request(app)
      .get(`/api/billing/mpesa/stk/${stk.body.data.checkoutId}`)
      .set("Cookie", cookies)
      .expect(200);
    expect(status.body.data.state).toBe("pending");
  });

  it("cancels an active subscription back to free tier", async () => {
    const { app, repos, student } = await build();
    student.subscriptionTier = "SEMESTER_PASS";
    student.planTier = "semester_pass";
    const cookies = seedSession(repos, student);

    const cancelled = await request(app)
      .post("/api/billing/cancel")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .expect(200);
    expect(cancelled.body.data.tier).toBe("free");
    expect(cancelled.body.data.dailyLimit).toBe(4);
  });

  it("consumes daily_credits_remaining before bonus_credits and preserves bonus credits", async () => {
    const { repos, student } = await build();
    student.dailyCreditsRemaining = 1;
    student.bonusCredits = 15;

    const first = await repos.users.deductCredits(student.id, 3);
    expect(first.ok).toBe(true);
    expect(first.user.dailyCreditsRemaining).toBe(0);
    expect(first.user.bonusCredits).toBe(13);

    const added = await repos.users.addBonusCredits(student.id, 15);
    expect(added.bonusCredits).toBe(28);
  });
});
