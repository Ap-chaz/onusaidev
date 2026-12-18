import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { sha256Hex } from "../src/utils/crypto.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({ corsOrigins: ["http://localhost:3000"] });
const CSRF = { Origin: "http://localhost:3000", "X-CSRF-Token": "test-csrf" };

function makeUser(email, fullName, role = "STUDENT") {
  return {
    id: randomUUID(),
    email,
    passwordHash: "hash",
    fullName,
    role,
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    institutionId: null,
    studyLevel: "LLB_4",
    language: "EN",
    lowDataMode: false,
    subscriptionTier: "FREE",
    mfaEnabled: role === "ADMIN",
    mfaSecret: role === "ADMIN" ? "SECRET" : null,
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    createdAt: new Date(),
  };
}

function cookieFor(repos, user) {
  const token = `m6-sid-${randomUUID()}`;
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

describe("Onus Connect M6: Admin & Moderator Management", () => {
  it("enforces admin MFA for rooms/challenges/moderators and lets moderators resolve reports", async () => {
    const admin = makeUser("admin@onus.test", "Admin", "ADMIN");
    const student = makeUser("s@students.uonbi.ac.ke", "Student A", "STUDENT");
    const modStudent = makeUser("mod@strathmore.edu", "Mod Student", "STUDENT");

    const repos = createFakeRepos({
      users: [admin, student, modStudent],
      caseBriefs: [
        {
          id: "carlill",
          caseName: "Carlill v Carbolic Smoke Ball Co",
          citation: "[1893] 1 QB 256",
          court: "Court of Appeal",
          year: 1893,
          unitId: "contract",
          facts: "Reward.",
          proceduralHistory: "Dismissed.",
          issues: ["Offer?"],
          holding: "Binding.",
          ratioDecidendi: "Unilateral offer.",
          statutesAndCasesCited: [],
          sourceUrl: "https://www.bailii.org/",
          treatmentStatus: "good_law",
          lastCheckedAt: "2026-12-01",
        },
      ],
      connectProfiles: [
        { userId: student.id, handle: "student_a", verifiedAt: new Date(), isModerator: false },
        { userId: modStudent.id, handle: "mod_student", verifiedAt: new Date(), isModerator: false },
      ],
      connectPosts: [
        {
          id: "post-bad",
          roomId: "room-1",
          kind: "discussion",
          body: "Spam post",
          authorId: student.id,
          status: "active",
          createdAt: new Date(),
        },
      ],
      connectRooms: [
        { id: "room-1", slug: "unit-contract", name: "Law of Contract", roomType: "unit", unitId: "contract" },
      ],
      connectReports: [
        {
          id: "rep-1",
          targetType: "post",
          targetId: "post-bad",
          targetUserId: student.id,
          reporterId: modStudent.id,
          reason: "spam_contact",
          notes: "Spam",
          status: "open",
          createdAt: new Date(),
        },
      ],
    });

    const app = createApp({ config, logger: silentLogger(), checkDatabase: async () => {}, repos });
    const cAdmin = cookieFor(repos, admin);
    const cStudent = cookieFor(repos, student);
    const cMod = cookieFor(repos, modStudent);

    // Non-moderator student blocked from report queue and admin rooms
    expect((await request(app).get("/api/admin/connect/reports").set("Cookie", cStudent)).status).toBe(403);
    expect((await request(app).get("/api/admin/connect/rooms").set("Cookie", cStudent)).status).toBe(403);

    // Admin promotes modStudent to Connect moderator
    const promo = await request(app)
      .patch(`/api/admin/connect/moderators/${modStudent.id}`)
      .set("Cookie", cAdmin)
      .set(CSRF)
      .send({ isModerator: true });
    expect(promo.status).toBe(200);
    expect(promo.body.data.isModerator).toBe(true);

    // Moderator can list & resolve Connect reports and hide the post
    const listRep = await request(app).get("/api/admin/connect/reports").set("Cookie", cMod);
    expect(listRep.status).toBe(200);
    expect(listRep.body.data).toHaveLength(1);

    const resolveRep = await request(app)
      .patch("/api/admin/connect/reports/rep-1")
      .set("Cookie", cMod)
      .set(CSRF)
      .send({ status: "resolved", reviewerNote: "Removed spam", actionTaken: "remove_post" });
    expect(resolveRep.status).toBe(200);
    expect(resolveRep.body.data.status).toBe("resolved");
    expect(repos.connect._tables.posts[0].status).toBe("removed");

    // Admin creates & archives a room
    const newRoom = await request(app)
      .post("/api/admin/connect/rooms")
      .set("Cookie", cAdmin)
      .set(CSRF)
      .send({ name: "KSL Civil Litigation", description: "ATP prep", roomType: "unit", unitId: "civil" });
    expect(newRoom.status).toBe(201);

    const archRoom = await request(app)
      .patch(`/api/admin/connect/rooms/${newRoom.body.data.id}`)
      .set("Cookie", cAdmin)
      .set(CSRF)
      .send({ isArchived: true });
    expect(archRoom.status).toBe(200);
    expect(archRoom.body.data.isArchived).toBe(true);

    // Admin schedules & cancels a Case of the Week
    const now = Date.now();
    const chal = await request(app)
      .post("/api/admin/connect/challenges")
      .set("Cookie", cAdmin)
      .set(CSRF)
      .send({
        briefId: "carlill",
        title: "Weekly Challenge",
        prompt: "Discuss unilateral offers in Kenyan retail.",
        startsAt: new Date(now).toISOString(),
        endsAt: new Date(now + 7 * 86_400_000).toISOString(),
      });
    expect(chal.status).toBe(201);
    expect(chal.body.data.unitId).toBe("contract");

    const cancelChal = await request(app)
      .patch(`/api/admin/connect/challenges/${chal.body.data.id}`)
      .set("Cookie", cAdmin)
      .set(CSRF)
      .send({ cancelled: true });
    expect(cancelChal.status).toBe(200);
    expect(cancelChal.body.data.status).toBe("cancelled");
  });
});
