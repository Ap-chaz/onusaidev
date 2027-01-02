import { randomUUID } from "node:crypto";

import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";
import { loadEnv } from "../src/config/env.js";
import { createCreditsMiddleware } from "../src/middleware/credits.js";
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

async function build(overrides = {}) {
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
    config: { ...config, ...overrides },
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

const LIVE = {
  intasendSecretKey: "sk-test",
  intasendPublishableKey: "pk-test",
  intasendWebhookSecret: "shared-challenge",
};
const json = (body) => new Response(JSON.stringify(body), { status: 200 });

describe("IntaSend payments", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Starts a checkout; `remote.invoice` is what IntaSend's status API then reports. */
  async function checkout(plan, overrides = {}) {
    const ctx = await build({ ...LIVE, ...overrides });
    const remote = { invoice: null };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        const body = JSON.parse(init.body);
        if (String(url).endsWith("/mpesa-stk-push/")) {
          remote.invoice = { invoice_id: "INV1", state: "PENDING", api_ref: body.api_ref };
        } else {
          expect(body).toEqual({ invoice_id: "INV1" });
        }
        return json({ invoice: remote.invoice });
      }),
    );
    const cookies = seedSession(ctx.repos, ctx.student);
    const res = await request(ctx.app)
      .post("/api/billing/mpesa/stk")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ phone: "0712345678", plan })
      .expect(201);
    const id = res.body.data.checkoutId;
    const status = () =>
      request(ctx.app).get(`/api/billing/mpesa/stk/${id}`).set("Cookie", cookies).expect(200);
    const webhook = (body) =>
      request(ctx.app)
        .post("/api/billing/intasend/webhook")
        .send({ api_ref: id, state: "COMPLETE", ...body });
    return { ...ctx, remote, status, webhook };
  }

  it("rejects webhooks with a missing or wrong challenge", async () => {
    const { webhook, student } = await checkout("exam_pass");
    await webhook({}).expect(403);
    await webhook({ challenge: "wrong" }).expect(403);
    expect(student.planTier ?? "free").toBe("free");
  });

  it("rejects every webhook when no secret is configured", async () => {
    const { webhook, student } = await checkout("exam_pass", { intasendWebhookSecret: null });
    await webhook({}).expect(403);
    await webhook({ challenge: null }).expect(403);
    await webhook({ challenge: "" }).expect(403);
    expect(student.planTier ?? "free").toBe("free");
  });

  it("activates the plan on a genuine webhook", async () => {
    const { webhook, status, student } = await checkout("exam_pass");
    await webhook({ challenge: "shared-challenge" }).expect(200);
    expect(student.planTier).toBe("exam_pass");
    expect((await status()).body.data.state).toBe("completed");
  });

  it("recovers a missed webhook from the status check, and credits it only once", async () => {
    const { app, remote, status, webhook, student } = await checkout("topup_15");
    expect((await status()).body.data.state).toBe("pending");
    remote.invoice = { ...remote.invoice, state: "COMPLETE", mpesa_reference: "TLB4XYZ12A" };
    expect((await status()).body.data).toMatchObject({ state: "completed", receipt: "TLB4XYZ12A" });
    await webhook({ challenge: "shared-challenge" }).expect(200);
    await app.locals.reconcilePendingCheckouts();
    expect(student.bonusCredits).toBe(15);
  });

  it("recovers a missed webhook in the background after the customer leaves", async () => {
    const { app, remote, student } = await checkout("semester_pass");
    remote.invoice = { ...remote.invoice, state: "COMPLETE" };
    await app.locals.reconcilePendingCheckouts();
    expect(student.planTier).toBe("semester_pass");
  });

  it("never activates from an invoice that belongs to another checkout", async () => {
    const { remote, status } = await checkout("exam_pass");
    remote.invoice = { ...remote.invoice, state: "COMPLETE", api_ref: "someone-else" };
    expect((await status()).body.data.state).toBe("pending");
  });
});

describe("Cancellation, refunds and retired models", () => {
  it("cancelling clears every paid plan field but keeps top-up credits", async () => {
    const { app, repos, student } = await build();
    Object.assign(student, {
      subscriptionTier: "SEMESTER_PASS",
      planTier: "semester_pass",
      planExpiresAt: new Date(Date.now() + 86_400_000),
      dailyCreditsRemaining: 20,
      bonusCredits: 15,
    });
    const res = await request(app)
      .post("/api/billing/cancel")
      .set("Cookie", seedSession(repos, student))
      .set(ORIGIN_HEADERS)
      .expect(200);
    expect(res.body.data).toMatchObject({ tier: "free", expiresAt: null, remainingToday: 4 });
    expect(student).toMatchObject({
      planTier: "free",
      planExpiresAt: null,
      dailyCreditsRemaining: 4,
      bonusCredits: 15,
    });
  });

  it("refunds daily and top-up credits to where they came from, once", async () => {
    const { repos, student } = await build();
    Object.assign(student, { dailyCreditsRemaining: 1, bonusCredits: 15 });
    const req = { user: student };
    await new Promise((resolve, reject) => {
      createCreditsMiddleware({ repos }).requireCredits(3, { deferDeduction: true })(
        req,
        {},
        (err) => (err ? reject(err) : resolve()),
      );
    });

    await req.creditDeduction.refund(); // nothing taken yet
    expect(student).toMatchObject({ dailyCreditsRemaining: 1, bonusCredits: 15 });
    await req.creditDeduction.deduct();
    expect(student).toMatchObject({ dailyCreditsRemaining: 0, bonusCredits: 13 });
    await req.creditDeduction.refund();
    await req.creditDeduction.refund();
    expect(student).toMatchObject({ dailyCreditsRemaining: 1, bonusCredits: 15 });
  });

  it("replaces the shut-down Gemini model even when it is still in the settings", () => {
    const old = "gemini-3.1-flash-lite-preview";
    const env = loadEnv({ NODE_ENV: "test", AI_MODEL_SIMPLE: old, AI_FALLBACK_MODELS: old });
    expect(env.aiModelSimple).toBe("gemini-3.1-flash-lite");
    expect(env.aiModelMoot).toBe("gemini-3.1-flash-lite");
    expect(env.aiFallbackModels).toEqual(["gemini-3.1-flash-lite"]);
  });
});
