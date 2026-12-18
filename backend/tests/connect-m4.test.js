import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { sha256Hex } from "../src/utils/crypto.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({ corsOrigins: ["http://localhost:3000"] });
const CSRF = { Origin: "http://localhost:3000", "X-CSRF-Token": "test-csrf" };

function makeUser(email, fullName, tier = "SEMESTER_SCHOLAR") {
  return {
    id: randomUUID(),
    email,
    passwordHash: "hash",
    fullName,
    role: "STUDENT",
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    institutionId: null,
    studyLevel: "LLB_3",
    language: "EN",
    lowDataMode: false,
    subscriptionTier: tier,
    mfaEnabled: false,
    mfaSecret: null,
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    createdAt: new Date(),
  };
}

function cookieFor(repos, user) {
  const token = `m4-sid-${randomUUID()}`;
  repos._tables.sessions.push({
    id: randomUUID(),
    userId: user.id,
    tokenHash: sha256Hex(token),
    expiresAt: new Date(Date.now() + 60 * 60_000),
    revokedAt: null,
    mfaVerifiedAt: new Date(),
    ipAddress: "127.0.0.1",
    userAgent: "vitest",
    createdAt: new Date(),
    lastUsedAt: new Date(),
  });
  return `onus.sid=${token}; onus.csrf=test-csrf`;
}

describe("Onus Connect M4: Peer IRAC Review (paid gating + AI second opinion)", () => {
  it("gates peer review to semester_scholar and up, and runs AI second opinion on submission", async () => {
    const freeUser = makeUser("free@students.uonbi.ac.ke", "Free Student", "FREE");
    const crunchUser = makeUser("crunch@students.uonbi.ac.ke", "Crunch Student", "EXAM_CRUNCH");
    const scholarA = makeUser("a@students.uonbi.ac.ke", "Scholar A", "SEMESTER_SCHOLAR");
    const scholarB = makeUser("b@strathmore.edu", "Scholar B", "SEMESTER_SCHOLAR");

    const repos = createFakeRepos({
      users: [freeUser, crunchUser, scholarA, scholarB],
      connectProfiles: [
        { userId: freeUser.id, handle: "free_u", verifiedAt: new Date() },
        { userId: crunchUser.id, handle: "crunch_u", verifiedAt: new Date() },
        { userId: scholarA.id, handle: "scholar_a", verifiedAt: new Date() },
        { userId: scholarB.id, handle: "scholar_b", verifiedAt: new Date() },
      ],
    });

    const app = createApp({ config, logger: silentLogger(), checkDatabase: async () => {}, repos });
    const cFree = cookieFor(repos, freeUser);
    const cCrunch = cookieFor(repos, crunchUser);
    const cA = cookieFor(repos, scholarA);
    const cB = cookieFor(repos, scholarB);

    expect((await request(app).get("/api/connect/peer-reviews").set("Cookie", cFree)).status).toBe(403);
    expect((await request(app).get("/api/connect/peer-reviews").set("Cookie", cCrunch)).status).toBe(403);

    const created = await request(app)
      .post("/api/connect/peer-reviews")
      .set("Cookie", cA)
      .set(CSRF)
      .send({
        unitId: "contract",
        questionText: "Advise whether a supermarket shelf display is an offer.",
        answerText:
          "The issue is whether a shelf display is an offer. Under Boots Cash Chemists, a shelf display is an invitation to treat. Applying the rule to these facts, the customer makes the offer at the till. Therefore no contract forms at the shelf.",
      });
    expect(created.status).toBe(201);
    const prId = created.body.data.id;

    // Self-claim blocked
    const selfClaim = await request(app)
      .post(`/api/connect/peer-reviews/${prId}/claim`)
      .set("Cookie", cA)
      .set(CSRF);
    expect(selfClaim.status).toBe(400);

    // Scholar B claims and submits review + AI second opinion
    const claimB = await request(app)
      .post(`/api/connect/peer-reviews/${prId}/claim`)
      .set("Cookie", cB)
      .set(CSRF);
    expect(claimB.status).toBe(200);
    expect(claimB.body.data.status).toBe("claimed");

    const reviewed = await request(app)
      .post(`/api/connect/peer-reviews/${prId}/submit`)
      .set("Cookie", cB)
      .set(CSRF)
      .send({
        peerFeedback: "Clear IRAC structure and accurate authority, though cite the exact year.",
        peerScore: 19,
      });
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.data.status).toBe("reviewed");
    expect(reviewed.body.data.peerScore).toBe(19);
    expect(reviewed.body.data.aiReview).toBeDefined();
    expect(reviewed.body.data.aiReview.score).toBeGreaterThan(0);

    const profB = await request(app).get("/api/connect/profile").set("Cookie", cB);
    expect(profB.body.data.totalPoints).toBe(5);
  });
});
