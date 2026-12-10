import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { sha256Hex } from "../src/utils/crypto.js";
import { hashPassword } from "../src/utils/password.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({ corsOrigins: ["http://localhost:3000"] });
const PASSWORD = "correct horse battery staple";
const ORIGIN_HEADERS = { Origin: "http://localhost:3000", "X-CSRF-Token": "test-csrf" };

/** @param {Record<string, any>} overrides */
function userRow(overrides = {}) {
  return {
    id: randomUUID(),
    email: "student@onus.test",
    passwordHash: "",
    fullName: "Wanjiku Kamau",
    role: "STUDENT",
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    institutionId: null,
    studyLevel: "LLB_3",
    language: "EN",
    lowDataMode: false,
    subscriptionTier: "FREE",
    mfaEnabled: false,
    mfaSecret: null,
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    createdAt: new Date(),
    ...overrides,
  };
}

/** @param {ReturnType<typeof createFakeRepos>} repos @param {any} user */
function seedSession(repos, user, { mfaVerified = true } = {}) {
  const token = `sec7-session-${randomUUID()}`;
  repos._tables.sessions.push({
    id: randomUUID(),
    userId: user.id,
    tokenHash: sha256Hex(token),
    expiresAt: new Date(Date.now() + 60 * 60_000),
    revokedAt: null,
    mfaVerifiedAt: mfaVerified ? new Date() : null,
    ipAddress: "127.0.0.1",
    userAgent: "vitest",
    createdAt: new Date(),
    lastUsedAt: new Date(),
  });
  return `onus.sid=${token}; onus.csrf=test-csrf`;
}

async function build(overrides = {}) {
  const passwordHash = await hashPassword(PASSWORD);
  const studentA = userRow({ email: "wanjiku@onus.test", passwordHash });
  const studentB = userRow({ email: "brian@onus.test", fullName: "Brian Odhiambo", passwordHash });
  const lecturer = userRow({
    email: "lecturer@onus.test",
    fullName: "Advocate Otieno",
    role: "LECTURER",
    passwordHash,
  });
  const admin = userRow({
    email: "admin@onus.test",
    fullName: "Amani Mwangi",
    role: "ADMIN",
    passwordHash,
    mfaEnabled: true,
  });

  const repos = createFakeRepos({
    users: [studentA, studentB, lecturer, admin],
    legalSources: [
      {
        id: "carlill",
        title: "Carlill v Carbolic Smoke Ball Co",
        shortLabel: "Carlill",
        unitId: "contract",
        type: "case",
        citation: "[1893] 1 QB 256",
        year: 1893,
        paragraphRef: "CA",
        excerpt: "Unilateral offer.",
        sourceUrl: "https://www.bailii.org/",
        verified: true,
        treatmentStatus: "good_law",
        lastCheckedAt: "2026-11-24",
      },
    ],
  });

  const app = createApp({
    config: { ...config, ...overrides },
    logger: silentLogger(),
    checkDatabase: async () => undefined,
    repos,
  });

  return { app, repos, studentA, studentB, lecturer, admin };
}

describe("Phase 7 Cross-Module Security & Kenyan DPA 2019 Verification", () => {
  it("enforces authentication and role boundaries across all protected endpoints", async () => {
    const { app, repos, studentA, lecturer, admin } = await build();

    // Unauthenticated rejected on all protected surfaces
    await request(app).get("/api/me").expect(401);
    await request(app).get("/api/units").expect(401);
    await request(app).get("/api/chats").expect(401);
    await request(app).get("/api/moot/sessions").expect(401);
    await request(app).get("/api/lecturer/overview").expect(401);
    await request(app).get("/api/admin/documents").expect(401);

    // Student cannot escalate to Lecturer, Admin Console, or Library Admin
    const studentCookies = seedSession(repos, studentA);
    await request(app).get("/api/lecturer/overview").set("Cookie", studentCookies).expect(403);
    await request(app).get("/api/admin/documents").set("Cookie", studentCookies).expect(403);
    await request(app).get("/api/admin/library/overview").set("Cookie", studentCookies).expect(403);

    // Lecturer cannot access Admin Console or Academic Library uploads
    const lecturerCookies = seedSession(repos, lecturer);
    await request(app).get("/api/admin/documents").set("Cookie", lecturerCookies).expect(403);
    await request(app).get("/api/admin/library/overview").set("Cookie", lecturerCookies).expect(403);

    // Admin without verified MFA cannot access Admin, Library Admin, or Lecturer routes
    const unverifiedAdmin = seedSession(repos, admin, { mfaVerified: false });
    await request(app).get("/api/admin/documents").set("Cookie", unverifiedAdmin).expect(403);
    await request(app).get("/api/admin/library/overview").set("Cookie", unverifiedAdmin).expect(403);
    await request(app).get("/api/lecturer/overview").set("Cookie", unverifiedAdmin).expect(403);
  });

  it("blocks CSRF and foreign origins on Phase 5 and Phase 6 write endpoints", async () => {
    const { app, repos, studentA } = await build();
    const cookies = seedSession(repos, studentA);

    await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookies)
      .send({ unitId: "contract", mode: "explain_simply", question: "Carlill" })
      .expect(403);

    await request(app)
      .post("/api/groups")
      .set("Cookie", cookies)
      .set({ Origin: "https://evil.example.com", "X-CSRF-Token": "test-csrf" })
      .send({ name: "CSRF Group", unitId: "contract" })
      .expect(403);
  });

  it("prevents IDOR across personal chats, notes, flashcards, and study groups", async () => {
    const { app, repos, studentA, studentB } = await build();
    const cookiesA = seedSession(repos, studentA);
    const cookiesB = seedSession(repos, studentB);

    const ask = await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ unitId: "contract", mode: "explain_simply", question: "Explain Carlill" })
      .expect(200);

    await request(app).get(`/api/chats/${ask.body.data.chatId}`).set("Cookie", cookiesB).expect(404);
    await request(app)
      .delete(`/api/chats/${ask.body.data.chatId}`)
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .expect(204);
    // Still exists for Student A
    await request(app).get(`/api/chats/${ask.body.data.chatId}`).set("Cookie", cookiesA).expect(200);

    const group = await request(app)
      .post("/api/groups")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ name: "Private Circle", unitId: "contract" })
      .expect(201);

    await request(app)
      .post(`/api/groups/${group.body.data.id}/notes`)
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .send({ text: "Intruder note" })
      .expect(403);
  });

  it("supports Kenyan DPA 2019 full data export and account deletion revocation", async () => {
    const { app, repos, studentA } = await build();
    const cookiesA = seedSession(repos, studentA);

    await request(app)
      .post("/api/library/notes")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ targetId: "carlill", body: "My private revision note" })
      .expect(201);

    await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ unitId: "contract", mode: "explain_simply", question: "Explain Carlill" })
      .expect(200);

    await request(app)
      .post("/api/flashcards")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ unitId: "contract", front: "Offer", ratio: "Clear intent", citation: "Carlill" })
      .expect(201);

    const exported = await request(app).get("/api/me/export").set("Cookie", cookiesA).expect(200);
    expect(exported.body.user.email).toBe("wanjiku@onus.test");
    expect(exported.body.notes).toHaveLength(1);
    expect(exported.body.chats).toHaveLength(1);
    expect(exported.body.flashcards.length).toBeGreaterThan(0);

    await request(app)
      .delete("/api/me")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(202);

    // All sessions revoked immediately after deletion request
    await request(app).get("/api/me").set("Cookie", cookiesA).expect(401);
  });

  it("never leaks internal stack traces or error details in production", async () => {
    const { app, repos, studentA } = await build({ nodeEnv: "production", isProduction: true });
    const cookiesA = seedSession(repos, studentA);

    repos.study.listUnits = async () => {
      throw new Error("SELECT secret_table failed at mysql://root:pass@host");
    };

    const res = await request(app).get("/api/units").set("Cookie", cookiesA).expect(500);
    expect(res.body.message).not.toContain("secret_table");
    expect(res.body.message).not.toContain("mysql://");
    expect(res.body.stack).toBeUndefined();
  });
});
