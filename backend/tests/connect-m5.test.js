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
    studyLevel: "LLB_2",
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
  const token = `m5-sid-${randomUUID()}`;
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

describe("Onus Connect M5: Cross-Campus Live Moot Matchmaking", () => {
  it("gates matchmaking to semester_scholar+, avoids same-campus pairing, and creates a Group Moot on cross-campus match", async () => {
    const uonId = randomUUID();
    const strathId = randomUUID();

    const freeU = makeUser("free@students.uonbi.ac.ke", "Free User", "FREE");
    const uonA = makeUser("a@students.uonbi.ac.ke", "UoN A");
    const uonB = makeUser("b@students.uonbi.ac.ke", "UoN B");
    const strathC = makeUser("c@strathmore.edu", "Strath C");

    const repos = createFakeRepos({
      users: [freeU, uonA, uonB, strathC],
      studyTopics: [
        {
          id: "t-contract",
          unitId: "contract",
          title: "Unilateral Offers",
          summary: "Carlill",
          issue: "Whether an advert binds as a unilateral offer.",
          rule: "Carlill binds.",
          application: "Apply facts.",
          bench: ["Does Carlill apply here?"],
          counter: ["Partridge v Crittenden says adverts are invitations to treat."],
          sourceIds: [],
        },
      ],
      connectProfiles: [
        { userId: freeU.id, handle: "free_u", institutionId: uonId, verifiedAt: new Date() },
        { userId: uonA.id, handle: "uon_a", institutionId: uonId, verifiedAt: new Date() },
        { userId: uonB.id, handle: "uon_b", institutionId: uonId, verifiedAt: new Date() },
        { userId: strathC.id, handle: "strath_c", institutionId: strathId, verifiedAt: new Date() },
      ],
    });
    repos._tables.institutions.push(
      { id: uonId, name: "University of Nairobi", slug: "uon", country: "Kenya", region: "Nairobi" },
      { id: strathId, name: "Strathmore University", slug: "strathmore", country: "Kenya", region: "Nairobi" },
    );

    const app = createApp({ config, logger: silentLogger(), checkDatabase: async () => {}, repos });
    const cFree = cookieFor(repos, freeU);
    const cUonA = cookieFor(repos, uonA);
    const cUonB = cookieFor(repos, uonB);
    const cStrath = cookieFor(repos, strathC);

    expect((await request(app).get("/api/connect/matchmaking/status").set("Cookie", cFree)).status).toBe(403);

    // UoN A joins -> waiting
    const j1 = await request(app)
      .post("/api/connect/matchmaking/join")
      .set("Cookie", cUonA)
      .set(CSRF)
      .send({ unitId: "contract", preferredSide: "appellant" });
    expect(j1.status).toBe(200);
    expect(j1.body.data.state).toBe("waiting");

    // UoN B (same campus) joins -> must NOT match with UoN A
    const j2 = await request(app)
      .post("/api/connect/matchmaking/join")
      .set("Cookie", cUonB)
      .set(CSRF)
      .send({ unitId: "contract", preferredSide: "respondent" });
    expect(j2.status).toBe(200);
    expect(j2.body.data.state).toBe("waiting");

    // Strathmore C (different campus) joins -> matches with UoN A!
    const j3 = await request(app)
      .post("/api/connect/matchmaking/join")
      .set("Cookie", cStrath)
      .set(CSRF)
      .send({ unitId: "contract", preferredSide: "respondent" });
    expect(j3.status).toBe(200);
    expect(j3.body.data.state).toBe("matched");
    expect(j3.body.data.opponentHandle).toBe("uon_a");
    expect(j3.body.data.groupId).toBeTruthy();
    expect(j3.body.data.mootId).toBeTruthy();

    // UoN A sees matched status on poll
    const pollA = await request(app).get("/api/connect/matchmaking/status").set("Cookie", cUonA);
    expect(pollA.status).toBe(200);
    expect(pollA.body.data.state).toBe("matched");
    expect(pollA.body.data.opponentHandle).toBe("strath_c");

    // UoN B can leave queue cleanly
    const leaveB = await request(app)
      .delete("/api/connect/matchmaking/leave")
      .set("Cookie", cUonB)
      .set(CSRF);
    expect(leaveB.status).toBe(200);
    expect(leaveB.body.data.state).toBe("idle");
  });
});
