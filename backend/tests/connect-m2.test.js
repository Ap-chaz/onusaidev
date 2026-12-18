import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { sha256Hex } from "../src/utils/crypto.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({ corsOrigins: ["http://localhost:3000"] });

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
  const token = `m2-sid-${randomUUID()}`;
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

describe("Onus Connect M2: Leaderboards", () => {
  it("computes student and university leaderboards from existing activity tables and excludes minors/unverified", async () => {
    const uonId = randomUUID();
    const strathId = randomUUID();

    const s1 = makeUser("a@students.uonbi.ac.ke", "Amina");
    const s2 = makeUser("b@strathmore.edu", "Brian");
    const minor = makeUser("m@strathmore.edu", "Minor");
    const unverified = makeUser("u@gmail.com", "Guest");

    const repos = createFakeRepos({
      users: [s1, s2, minor, unverified],
      connectProfiles: [
        {
          userId: s1.id,
          handle: "amina_uon",
          institutionId: uonId,
          studyLevel: "LLB_2",
          verifiedAt: new Date(),
          isUnder18: false,
          profilePublic: true,
        },
        {
          userId: s2.id,
          handle: "brian_strath",
          institutionId: strathId,
          studyLevel: "LLB_3",
          verifiedAt: new Date(),
          isUnder18: false,
          profilePublic: true,
        },
        {
          userId: minor.id,
          handle: "minor_strath",
          institutionId: strathId,
          studyLevel: "LLB_1",
          verifiedAt: new Date(),
          isUnder18: true,
          profilePublic: false,
        },
        {
          userId: unverified.id,
          handle: "guest_u",
          institutionId: null,
          studyLevel: "LLB_1",
          verifiedAt: null,
          isUnder18: false,
          profilePublic: true,
        },
      ],
    });

    repos._tables.institutions.push(
      { id: uonId, name: "University of Nairobi", slug: "uon", country: "Kenya", region: "Nairobi" },
      { id: strathId, name: "Strathmore University", slug: "strathmore", country: "Kenya", region: "Nairobi" },
    );

    const now = new Date();
    const oldDate = new Date(now.getTime() - 14 * 86_400_000);

    // s1 has 1 recent IRAC attempt + 2 recent quiz correct + 1 day streak
    repos.study._tables.iracAttempts.push({
      id: randomUUID(),
      userId: s1.id,
      unitId: "contract",
      createdAt: now,
    });
    repos.study._tables.quizAttempts.push(
      { userId: s1.id, unitId: "contract", correct: true, createdAt: now },
      { userId: s1.id, unitId: "contract", correct: true, createdAt: now },
    );
    repos.study._tables.activityDays.set(s1.id, new Set([now.toISOString().slice(0, 10)]));

    // s2 has 1 old moot (only counts in all_time)
    repos.ai._mootSessions.set("moot-old", {
      id: "moot-old",
      userId: s2.id,
      unitId: "torts",
      status: "complete",
      updatedAt: oldDate.toISOString(),
    });

    // minor has huge activity that must be excluded
    repos.study._tables.iracAttempts.push(
      { id: randomUUID(), userId: minor.id, unitId: "contract", createdAt: now },
      { id: randomUUID(), userId: minor.id, unitId: "contract", createdAt: now },
    );

    const app = createApp({ config, logger: silentLogger(), checkDatabase: async () => {}, repos });
    const cookie = cookieFor(repos, s1);

    const weeklyStudents = await request(app)
      .get("/api/connect/leaderboards?scope=students&period=weekly")
      .set("Cookie", cookie);
    expect(weeklyStudents.status).toBe(200);
    const handles = weeklyStudents.body.data.map((r) => r.id);
    expect(handles).toEqual(["amina_uon", "brian_strath"]);
    expect(handles).not.toContain("minor_strath");
    expect(handles).not.toContain("guest_u");
    expect(weeklyStudents.body.data[0].points).toBe(10 + 4 + 3);
    expect(weeklyStudents.body.data[1].points).toBe(0);

    const allTimeStudents = await request(app)
      .get("/api/connect/leaderboards?scope=students&period=all_time")
      .set("Cookie", cookie);
    expect(allTimeStudents.status).toBe(200);
    expect(allTimeStudents.body.data.find((r) => r.id === "brian_strath").points).toBe(15);

    const unis = await request(app)
      .get("/api/connect/leaderboards?scope=universities&period=weekly&unitId=contract")
      .set("Cookie", cookie);
    expect(unis.status).toBe(200);
    expect(unis.body.data[0].label).toBe("University of Nairobi");
    expect(unis.body.data[0].points).toBe(17);
  });
});
