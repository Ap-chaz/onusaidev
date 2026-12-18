import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { sha256Hex } from "../src/utils/crypto.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({ corsOrigins: ["http://localhost:3000"] });
const CSRF = { Origin: "http://localhost:3000", "X-CSRF-Token": "test-csrf" };

function makeUser(email, fullName) {
  return {
    id: randomUUID(),
    email,
    passwordHash: "hash",
    fullName,
    role: "STUDENT",
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    institutionId: null,
    studyLevel: "LLB_2",
    language: "EN",
    lowDataMode: false,
    subscriptionTier: "FREE",
    mfaEnabled: false,
    mfaSecret: null,
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    createdAt: new Date(),
  };
}

function cookieFor(repos, user) {
  const token = `m3-sid-${randomUUID()}`;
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

describe("Onus Connect M3: Case of the Week & Reputation", () => {
  it("scores challenge IRAC entries via existing marker, allows peer votes, and updates unit reputation", async () => {
    const uonId = randomUUID();
    const s1 = makeUser("a@students.uonbi.ac.ke", "Amina");
    const s2 = makeUser("b@students.uonbi.ac.ke", "Brian");

    const repos = createFakeRepos({
      users: [s1, s2],
      studyUnits: [{ id: "contract", slug: "contract", name: "Law of Contract", code: "Cap. 23", level: "LLB", description: "", documentCount: 1, topics: [] }],
      caseBriefs: [
        {
          id: "carlill",
          caseName: "Carlill v Carbolic Smoke Ball Co",
          citation: "[1893] 1 QB 256",
          court: "Court of Appeal",
          year: 1893,
          unitId: "contract",
          facts: "Reward advert.",
          proceduralHistory: "Dismissed.",
          issues: ["Unilateral offer?"],
          holding: "Binding.",
          ratioDecidendi: "Performance accepts unilateral offer.",
          statutesAndCasesCited: [],
          sourceUrl: "https://www.bailii.org/",
          treatmentStatus: "good_law",
          lastCheckedAt: "2026-12-01",
        },
      ],
      connectProfiles: [
        { userId: s1.id, handle: "amina_uon", institutionId: uonId, studyLevel: "LLB_2", verifiedAt: new Date() },
        { userId: s2.id, handle: "brian_uon", institutionId: uonId, studyLevel: "LLB_3", verifiedAt: new Date() },
      ],
      connectChallenges: [
        {
          id: "chal-1",
          briefId: "carlill",
          unitId: "contract",
          title: "Unilateral Offers",
          prompt: "Advise whether a reward advert for the first 10 buyers binds.",
          startsAt: new Date(Date.now() - 3600_000),
          endsAt: new Date(Date.now() + 86_400_000),
          cancelled: false,
        },
      ],
    });
    repos._tables.institutions.push({ id: uonId, name: "University of Nairobi", slug: "uon", country: "Kenya", region: "Nairobi" });

    const app = createApp({ config, logger: silentLogger(), checkDatabase: async () => {}, repos });
    const c1 = cookieFor(repos, s1);
    const c2 = cookieFor(repos, s2);

    const submitRes = await request(app)
      .post("/api/connect/challenges/chal-1/entries")
      .set("Cookie", c1)
      .set(CSRF)
      .send({
        answerText:
          "The issue is whether the advert creates a binding unilateral offer. Under Carlill v Carbolic Smoke Ball Co [1893] 1 QB 256, performance accepts a unilateral offer. Applying the rule to these facts, the limit to 10 buyers shows clear intent. Therefore, a contract was formed.",
      });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.data.entry.iracScore).toBeGreaterThan(0);
    expect(submitRes.body.data.pointsAwarded).toBeGreaterThanOrEqual(5);
    const entryId = submitRes.body.data.entry.id;

    // Self-vote blocked
    const selfVote = await request(app)
      .put(`/api/connect/challenges/chal-1/entries/${entryId}/vote`)
      .set("Cookie", c1)
      .set(CSRF);
    expect(selfVote.status).toBe(400);

    // Peer vote succeeds and grants +1 rep
    const peerVote = await request(app)
      .put(`/api/connect/challenges/chal-1/entries/${entryId}/vote`)
      .set("Cookie", c2)
      .set(CSRF);
    expect(peerVote.status).toBe(200);
    expect(peerVote.body.data.voteCount).toBe(1);

    const prof = await request(app).get("/api/connect/profile").set("Cookie", c1);
    expect(prof.status).toBe(200);
    expect(prof.body.data.totalPoints).toBe(submitRes.body.data.pointsAwarded + 1);
    expect(prof.body.data.unitReputation[0].unitId).toBe("contract");
  });
});
