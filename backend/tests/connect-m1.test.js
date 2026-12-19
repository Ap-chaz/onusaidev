import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { sha256Hex } from "../src/utils/crypto.js";
import { stripContactDetails } from "../src/utils/connect-sanitize.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({ corsOrigins: ["http://localhost:3000"] });
const CSRF = { Origin: "http://localhost:3000", "X-CSRF-Token": "test-csrf" };

function makeUser(overrides = {}) {
  return {
    id: randomUUID(),
    email: "student@students.uonbi.ac.ke",
    passwordHash: "hash",
    fullName: "Amina Mwangi",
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
    ...overrides,
  };
}

function cookieFor(repos, user) {
  const token = `connect-sid-${randomUUID()}`;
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

function buildApp() {
  const uonId = randomUUID();
  const strathId = randomUUID();

  const uonStudent = makeUser({
    email: "amina@students.uonbi.ac.ke",
    fullName: "Amina Mwangi",
    studyLevel: "LLB_2",
  });
  const strathStudent = makeUser({
    email: "brian@strathmore.edu",
    fullName: "Brian Otieno",
    studyLevel: "LLB_3",
  });
  const unverifiedGmail = makeUser({
    email: "outsider@gmail.com",
    fullName: "Guest User",
    studyLevel: "LLB_1",
  });
  const moderator = makeUser({
    email: "mod@ku.ac.ke",
    fullName: "Grace Wanjiru",
    studyLevel: "LLB_4",
  });

  const repos = createFakeRepos({
    users: [uonStudent, strathStudent, unverifiedGmail, moderator],
    institutionDomains: [
      { domain: "students.uonbi.ac.ke", institutionId: uonId },
      { domain: "strathmore.edu", institutionId: strathId },
    ],
    connectProfiles: [
      {
        userId: moderator.id,
        handle: "mod_grace",
        institutionId: uonId,
        studyLevel: "LLB_4",
        region: "Nairobi",
        bio: "Campus moderator",
        verifiedAt: new Date(),
        isModerator: true,
        showRealName: false,
        recruiterOptIn: false,
        isUnder18: false,
        profilePublic: true,
      },
    ],
    connectRooms: [
      {
        id: "room-contract",
        slug: "unit-contract",
        name: "Law of Contract",
        description: "Cross-campus Contract Law discussion",
        roomType: "unit",
        unitId: "contract",
      },
      {
        id: "room-nairobi",
        slug: "region-nairobi",
        name: "Nairobi",
        description: "Nairobi law students",
        roomType: "region",
        region: "Nairobi",
      },
    ],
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
        lastCheckedAt: "2026-12-01",
      },
    ],
  });

  repos._tables.institutions.push(
    { id: uonId, name: "University of Nairobi", slug: "uon", country: "Kenya", region: "Nairobi" },
    { id: strathId, name: "Strathmore University", slug: "strathmore", country: "Kenya", region: "Nairobi" },
  );

  const app = createApp({ config, logger: silentLogger(), checkDatabase: async () => {}, repos });
  return {
    app,
    repos,
    uonStudent,
    strathStudent,
    unverifiedGmail,
    moderator,
    cookies: {
      uon: cookieFor(repos, uonStudent),
      strath: cookieFor(repos, strathStudent),
      unverified: cookieFor(repos, unverifiedGmail),
      mod: cookieFor(repos, moderator),
    },
  };
}

describe("Connect sanitizer", () => {
  it("strips links, emails, phones and @handles while preserving legal citations", () => {
    const out = stripContactDetails(
      "See [2010] eKLR and Cap. 23 s. 2. Call 0712345678 or +254 712 345 678, email test@example.com, visit https://evil.com or @myhandle on WhatsApp.",
    );
    expect(out.text).toContain("[2010] eKLR");
    expect(out.text).toContain("Cap. 23 s. 2");
    expect(out.text).not.toContain("0712345678");
    expect(out.text).not.toContain("test@example.com");
    expect(out.text).not.toContain("evil.com");
    expect(out.text).not.toContain("@myhandle");
    expect(out.text.toLowerCase()).not.toContain("whatsapp");
    expect(out.removed).toBeGreaterThanOrEqual(5);
  });
});

describe("Onus Connect M1: profiles, rooms, posts, moderation & DPA 2019", () => {
  it("requires auth on Connect endpoints", async () => {
    const { app } = buildApp();
    const res = await request(app).get("/api/connect/rooms");
    expect(res.status).toBe(401);
  });

  it("auto-verifies campus email domain, hides real name by default, and enforces under-18 privacy", async () => {
    const { app, cookies } = buildApp();

    const prof = await request(app).get("/api/connect/profile").set("Cookie", cookies.uon);
    expect(prof.status).toBe(200);
    expect(prof.body.data.verified).toBe(true);
    expect(prof.body.data.institutionName).toBe("University of Nairobi");
    expect(prof.body.data.showRealName).toBe(false);
    expect(prof.body.data.recruiterOptIn).toBe(false);

    // Public view omits realName when showRealName is false
    const pub1 = await request(app)
      .get(`/api/connect/profiles/${prof.body.data.handle}`)
      .set("Cookie", cookies.strath);
    expect(pub1.status).toBe(200);
    expect(pub1.body.data.realName).toBeUndefined();

    // Under-18 cannot opt into recruiter visibility and gets no public profile
    const badMinor = await request(app)
      .put("/api/connect/profile")
      .set("Cookie", cookies.uon)
      .set(CSRF)
      .send({ isUnder18: true, recruiterOptIn: true });
    expect(badMinor.status).toBe(400);

    const minorOk = await request(app)
      .put("/api/connect/profile")
      .set("Cookie", cookies.uon)
      .set(CSRF)
      .send({ isUnder18: true, bio: "Reach me at 0712345678" });
    expect(minorOk.status).toBe(200);
    expect(minorOk.body.data.profilePublic).toBe(false);
    expect(minorOk.body.data.recruiterOptIn).toBe(false);
    expect(minorOk.body.data.bio).not.toContain("0712345678");

    const pubMinor = await request(app)
      .get(`/api/connect/profiles/${prof.body.data.handle}`)
      .set("Cookie", cookies.strath);
    expect(pubMinor.status).toBe(404);
  });

  it("lets verified-email non-.ac.ke users read and post in rooms while still gating campus domain badge verify", async () => {
    const { app, cookies } = buildApp();

    const rooms = await request(app).get("/api/connect/rooms").set("Cookie", cookies.unverified);
    expect(rooms.status).toBe(200);
    expect(rooms.body.data.length).toBe(2);

    const verifyAttempt = await request(app)
      .post("/api/connect/profile/verify")
      .set("Cookie", cookies.unverified)
      .set(CSRF);
    expect(verifyAttempt.status).toBe(400);

    const postAttempt = await request(app)
      .post("/api/connect/rooms/room-contract/posts")
      .set("Cookie", cookies.unverified)
      .set(CSRF)
      .send({ kind: "question", body: "Can a unilateral offer be revoked before performance?" });
    expect(postAttempt.status).toBe(201);
  });

  it("supports join/leave, source-cited posts, reactions, blocking, reporting, moderator delete and rate limiting", async () => {
    const { app, cookies, uonStudent, strathStudent } = buildApp();

    const joinRes = await request(app)
      .post("/api/connect/rooms/room-contract/join")
      .set("Cookie", cookies.uon)
      .set(CSRF);
    expect(joinRes.status).toBe(200);
    expect(joinRes.body.data.joined).toBe(true);

    // Invalid sourceId rejected
    const badSrc = await request(app)
      .post("/api/connect/rooms/room-contract/posts")
      .set("Cookie", cookies.uon)
      .set(CSRF)
      .send({ kind: "resource", body: "Check this authority.", sourceId: "nonexistent" });
    expect(badSrc.status).toBe(400);

    // Valid post with verified source + stripped link
    const created = await request(app)
      .post("/api/connect/rooms/room-contract/posts")
      .set("Cookie", cookies.uon)
      .set(CSRF)
      .send({
        kind: "question",
        title: "Unilateral offers",
        body: "See Carlill on unilateral offers. Ping me on https://t.me/test",
        sourceId: "carlill",
      });
    expect(created.status).toBe(201);
    expect(created.body.data.post.sourceLabel).toContain("Carlill");
    expect(created.body.data.post.body).not.toContain("t.me");
    expect(created.body.data.strippedContactCount).toBeGreaterThanOrEqual(1);
    const postId = created.body.data.post.id;

    // Self-reaction blocked; peer reaction succeeds
    const selfReact = await request(app)
      .put(`/api/connect/posts/${postId}/reactions`)
      .set("Cookie", cookies.uon)
      .set(CSRF)
      .send({ reaction: "helpful" });
    expect(selfReact.status).toBe(400);

    const peerReact = await request(app)
      .put(`/api/connect/posts/${postId}/reactions`)
      .set("Cookie", cookies.strath)
      .set(CSRF)
      .send({ reaction: "helpful" });
    expect(peerReact.status).toBe(200);
    expect(peerReact.body.data.helpfulCount).toBe(1);

    // Report post
    const reportRes = await request(app)
      .post("/api/connect/reports")
      .set("Cookie", cookies.strath)
      .set(CSRF)
      .send({ targetType: "post", targetId: postId, reason: "spam_contact", notes: "Tried to share link" });
    expect(reportRes.status).toBe(201);

    // Block hides post from blocker
    const blockRes = await request(app)
      .post(`/api/connect/blocks/${uonStudent.id}`)
      .set("Cookie", cookies.strath)
      .set(CSRF);
    expect(blockRes.status).toBe(201);

    const feedAfterBlock = await request(app)
      .get("/api/connect/rooms/room-contract/posts")
      .set("Cookie", cookies.strath);
    expect(feedAfterBlock.body.data).toHaveLength(0);

    // Non-author non-moderator cannot delete post
    const forbidDel = await request(app)
      .delete(`/api/connect/posts/${postId}`)
      .set("Cookie", cookies.strath)
      .set(CSRF);
    expect(forbidDel.status).toBe(403);

    // Moderator can delete post
    const modDel = await request(app)
      .delete(`/api/connect/posts/${postId}`)
      .set("Cookie", cookies.mod)
      .set(CSRF);
    expect(modDel.status).toBe(200);

    // Post rate limit (max 6/min on strath user)
    for (let i = 0; i < 6; i += 1) {
      const ok = await request(app)
        .post("/api/connect/rooms/room-contract/posts")
        .set("Cookie", cookies.strath)
        .set(CSRF)
        .send({ kind: "discussion", body: `Valid legal point number ${i + 1} on offer and acceptance.` });
      expect(ok.status).toBe(201);
    }
    const limited = await request(app)
      .post("/api/connect/rooms/room-contract/posts")
      .set("Cookie", cookies.strath)
      .set(CSRF)
      .send({ kind: "discussion", body: "Seventh post in one minute should be rate limited." });
    expect(limited.status).toBe(429);

    // DPA 2019 export & delete
    const exp = await request(app).get("/api/me/export").set("Cookie", cookies.uon);
    expect(exp.status).toBe(200);
    expect(exp.body.connect).toBeDefined();
    expect(exp.body.connect.posts.length).toBe(1);

    const delMe = await request(app).delete("/api/me").set("Cookie", cookies.uon).set(CSRF);
    expect(delMe.status).toBe(202);
    expect(strathStudent.id).toBeTruthy();
  });
});
