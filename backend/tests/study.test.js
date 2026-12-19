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
function seedSession(repos, user) {
  const token = `study-session-${randomUUID()}`;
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

async function build() {
  const passwordHash = await hashPassword(PASSWORD);
  const studentA = userRow({ email: "wanjiku@onus.test", fullName: "Wanjiku Kamau", passwordHash });
  const studentB = userRow({ email: "brian@onus.test", fullName: "Brian Odhiambo", passwordHash });

  const repos = createFakeRepos({
    users: [studentA, studentB],
    studyUnits: [
      {
        id: "contract",
        slug: "law-of-contract",
        name: "Law of Contract",
        code: "Cap. 23",
        level: "LLB",
        description: "Offer, acceptance and consideration.",
        documentCount: 2,
        topics: [
          {
            id: "c1",
            unitId: "contract",
            title: "Consideration",
            summary: "Consideration",
            readings: [],
          },
        ],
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
        excerpt: "A unilateral offer can be accepted by performance.",
        sourceUrl: "https://www.bailii.org/",
        verified: true,
        treatmentStatus: "good_law",
        ratio: "Performance of conditions accepts a unilateral offer.",
        lastCheckedAt: "2026-11-24",
      },
      {
        id: "roscorla",
        title: "Roscorla v Thomas",
        shortLabel: "Roscorla",
        unitId: "contract",
        type: "case",
        citation: "(1842) 3 QB 234",
        year: 1842,
        paragraphRef: "QB",
        excerpt: "Past consideration is not good consideration.",
        sourceUrl: "https://www.bailii.org/",
        verified: true,
        treatmentStatus: "good_law",
        ratio: "Past consideration does not support a later promise.",
        lastCheckedAt: "2026-11-24",
      },
    ],
    caseBriefs: [
      {
        id: "carlill",
        caseName: "Carlill v Carbolic Smoke Ball Co",
        citation: "[1893] 1 QB 256",
        court: "Court of Appeal",
        year: 1893,
        unitId: "contract",
        facts: "Advertised reward for influenza.",
        proceduralHistory: "Appeal dismissed.",
        issues: ["Was the advert a binding offer?"],
        holding: "Yes, unilateral offer.",
        ratioDecidendi: "Performance of conditions constitutes acceptance.",
        statutesAndCasesCited: ["Law of Contract Act (Cap. 23)"],
        sourceUrl: "https://www.bailii.org/",
        treatmentStatus: "good_law",
        lastCheckedAt: "2026-11-24",
      },
    ],
    briefEndorsements: {
      carlill: "Advocate Grace Otieno (Lecturer)",
    },
    graphNodes: [
      {
        id: "carlill",
        label: "Carlill",
        citation: "[1893] 1 QB 256",
        summary: "Unilateral offer.",
      },
      { id: "cap23", label: "Cap. 23", citation: "Cap. 23", summary: "Reception statute." },
    ],
    graphEdges: [{ from: "carlill", to: "cap23", relation: "relied_on" }],
    studyTopics: [
      {
        id: "consideration",
        title: "Consideration & past acts",
        unitId: "contract",
        sourceIds: ["roscorla"],
        issue: "Whether past performance supports a subsequent promise.",
        rule: "Past consideration is not good consideration under Roscorla v Thomas.",
        application: "Identify the issue. Check whether the act preceded the promise.",
        bench: ["Are there exceptions in Kenyan law?", "Did the promisor request the act?"],
        counter: ["Counsel submits the repair was requested impliedly."],
      },
      {
        id: "unilateral-offer",
        title: "Unilateral offers & Carlill",
        unitId: "contract",
        sourceIds: ["carlill"],
        issue: "Whether an advertisement constitutes a binding unilateral offer.",
        rule: "An advertisement showing clear intent to be bound may be accepted by performance (Carlill).",
        application: "Check whether conditions were stated and performed.",
        bench: ["Was notice of acceptance waived?", "What showed serious intent?"],
        counter: ["Counsel argues the advert was a mere puff, not an offer."],
      },
    ],
    quizQuestions: [
      {
        id: "q1",
        unitId: "contract",
        topic: "Offer",
        type: "mcq",
        sourceId: "carlill",
        prompt: "How was Carlill's offer accepted?",
        options: [
          { id: "a", text: "Written letter" },
          { id: "b", text: "Performing the stated conditions" },
        ],
        key: {
          correct: "b",
          explanation: "Performance supplies acceptance.",
          expected: "Performing the stated conditions",
        },
      },
    ],
    pastPapers: [
      {
        id: "p1",
        title: "Past consideration",
        institution: "UoN",
        year: 2024,
        unitId: "contract",
        level: "LLB",
        marks: 20,
        question: "Kamau fixed Njeri's matatu unasked; Njeri later promised payment. Advise Kamau.",
        key: {
          authorities: [{ sourceId: "roscorla", terms: ["roscorla", "past consideration"] }],
          outline: ["Issue", "Rule", "Application", "Conclusion"],
        },
      },
    ],
  });

  const app = createApp({
    config,
    logger: silentLogger(),
    checkDatabase: async () => undefined,
    repos,
  });

  return { app, repos, studentA, studentB };
}

describe("Phase 5B Student Study API", () => {
  it("requires authentication on student study routes", async () => {
    const { app } = await build();
    await request(app).get("/api/units").expect(401);
    await request(app).get("/api/library").expect(401);
    await request(app).get("/api/flashcards").expect(401);
    await request(app).get("/api/groups").expect(401);
  });

  it("isolates personal notes, bookmarks, offline packs, and tracks studied briefs & citation graph", async () => {
    const { app, repos, studentA, studentB } = await build();
    const cookiesA = seedSession(repos, studentA);
    const cookiesB = seedSession(repos, studentB);

    const briefs = await request(app).get("/api/briefs").set("Cookie", cookiesA).expect(200);
    expect(briefs.body.data[0].reviewedBy).toBe("Advocate Grace Otieno (Lecturer)");

    const graph = await request(app).get("/api/graph/carlill").set("Cookie", cookiesA).expect(200);
    expect(graph.body.data.authorities).toHaveLength(1);

    await request(app)
      .post("/api/briefs/carlill/studied")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(200);

    const note = await request(app)
      .post("/api/library/notes")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ targetId: "carlill", body: "Key unilateral offer test" })
      .expect(201);
    expect(note.body.data.targetLabel).toBe("Carlill v Carbolic Smoke Ball Co");

    await request(app)
      .put("/api/library/bookmarks/carlill")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(200);

    await request(app)
      .post("/api/units/contract/offline-pack")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(403);

    studentA.subscriptionTier = "SEMESTER_SCHOLAR";

    const pack = await request(app)
      .post("/api/units/contract/offline-pack")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(200);
    expect(pack.body.data.briefCount).toBe(1);

    // Student B cannot delete Student A's note or see Student A's saved shelf
    await request(app)
      .delete(`/api/library/notes/${note.body.data.id}`)
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .expect(204);

    const libA = await request(app).get("/api/library").set("Cookie", cookiesA).expect(200);
    expect(libA.body.data.notes).toHaveLength(1);
    expect(libA.body.data.bookmarks).toHaveLength(1);
    expect(libA.body.data.packs).toHaveLength(1);

    const libB = await request(app).get("/api/library").set("Cookie", cookiesB).expect(200);
    expect(libB.body.data.notes).toHaveLength(0);
    expect(libB.body.data.bookmarks).toHaveLength(0);
  });

  it("grades quizzes without exposing answer keys, scores IRAC, and schedules flashcards", async () => {
    const { app, repos, studentA } = await build();
    studentA.dailyCreditsRemaining = 25;
    const cookies = seedSession(repos, studentA);

    const quiz = await request(app)
      .get("/api/quizzes?unit=contract")
      .set("Cookie", cookies)
      .expect(200);
    expect(quiz.body.data[0].key).toBeUndefined();

    const sub = await request(app)
      .post("/api/quizzes/submit")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ questionId: "q1", optionId: "b" })
      .expect(200);
    expect(sub.body.data.correct).toBe(true);

    // IRAC rejects trivial answers and marks structured answers
    await request(app)
      .post("/api/irac/review")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ paperId: "p1", questionText: "", unitId: "contract", answer: "Too short" })
      .expect(400);

    const irac = await request(app)
      .post("/api/irac/review")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({
        paperId: "p1",
        questionText: "",
        unitId: "contract",
        answer:
          "The issue is whether past consideration binds Njeri. Under Roscorla v Thomas, past consideration is not good consideration. Here, Kamau did the work before the promise. Therefore, Njeri's promise is likely unenforceable.",
      })
      .expect(200);
    expect(irac.body.data.score).toBeGreaterThan(15);
    expect(irac.body.data.components).toHaveLength(4);

    // Flashcards & progress
    const cards = await request(app).get("/api/flashcards").set("Cookie", cookies).expect(200);
    expect(cards.body.data.length).toBeGreaterThan(0);

    const rated = await request(app)
      .post(`/api/flashcards/${cards.body.data[0].id}/rate`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ rating: "good" })
      .expect(200);
    expect(rated.body.data.intervalDays).toBe(1);
    expect(rated.body.data.repetitions).toBe(1);

    const custom = await request(app)
      .post("/api/flashcards")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({
        unitId: "contract",
        front: "Offer",
        ratio: "Clear willingness to contract",
        citation: "",
      })
      .expect(201);
    expect(custom.body.data.custom).toBe(true);

    const progress = await request(app)
      .get("/api/revision/progress")
      .set("Cookie", cookies)
      .expect(200);
    expect(progress.body.data.quizAccuracy).toBe(100);
    expect(progress.body.data.streakDays).toBeGreaterThanOrEqual(1);
  });

  it("enforces study group membership and runs collaborative reading, deck, and moot workflows", async () => {
    const { app, repos, studentA, studentB } = await build();
    const cookiesA = seedSession(repos, studentA);
    const cookiesB = seedSession(repos, studentB);

    const created = await request(app)
      .post("/api/groups")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ name: "UoN Contract Circle", unitId: "contract" })
      .expect(201);
    const groupId = created.body.data.id;
    const inviteCode = created.body.data.inviteCode;

    // Non-member rejected
    await request(app)
      .post(`/api/groups/${groupId}/reading`)
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .send({ title: "Unauthorized item" })
      .expect(403);

    // Student B joins with code
    const joined = await request(app)
      .post("/api/groups/join")
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .send({ code: inviteCode })
      .expect(200);
    expect(joined.body.data.members).toHaveLength(2);

    const withReading = await request(app)
      .post(`/api/groups/${groupId}/reading`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ title: "Read Roscorla v Thomas" })
      .expect(201);
    const readingId = withReading.body.data.reading[0].id;

    const toggled = await request(app)
      .put(`/api/groups/${groupId}/reading/${readingId}`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(200);
    expect(toggled.body.data.reading[0].doneBy).toContain("me");

    // Start group moot, assign seats, play demo rounds, and score verdict
    const mootStarted = await request(app)
      .post(`/api/groups/${groupId}/moots`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ problemId: "consideration" })
      .expect(201);
    const mootId = mootStarted.body.data.moots[0].id;

    await request(app)
      .put(`/api/groups/${groupId}/moots/${mootId}/seats`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ seat: "appellant", memberId: "me" })
      .expect(200);
    await request(app)
      .put(`/api/groups/${groupId}/moots/${mootId}/seats`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ seat: "respondent", memberId: studentB.id })
      .expect(200);
    await request(app)
      .put(`/api/groups/${groupId}/moots/${mootId}/seats`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ seat: "bench", memberId: "me" })
      .expect(200);

    await request(app)
      .post(`/api/groups/${groupId}/moots/${mootId}/begin`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(200);

    for (let i = 0; i < 4; i += 1) {
      await request(app)
        .post(`/api/groups/${groupId}/moots/${mootId}/turns`)
        .set("Cookie", cookiesA)
        .set(ORIGIN_HEADERS)
        .send({ demoDraft: true })
        .expect(201);
    }

    const finished = await request(app)
      .post(`/api/groups/${groupId}/moots/${mootId}/verdict`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ appellantScore: 0, respondentScore: 0, comment: "", demoDraft: true })
      .expect(200);
    expect(finished.body.data.moots[0].status).toBe("complete");
    expect(finished.body.data.moots[0].verdict).toBeTruthy();
  });

  it("closes open group moots and rejects already closed or complete moots", async () => {
    const { app, repos, studentA, studentB } = await build();
    const cookiesA = seedSession(repos, studentA);
    const cookiesB = seedSession(repos, studentB);

    const created = await request(app)
      .post("/api/groups")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ name: "Close Moot Circle", unitId: "contract" })
      .expect(201);
    const groupId = created.body.data.id;

    const openMoot = await request(app)
      .post(`/api/groups/${groupId}/moots`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ problemId: "consideration" })
      .expect(201);
    const openId = openMoot.body.data.moots[0].id;

    // Non-members cannot close a moot.
    await request(app)
      .post(`/api/groups/${groupId}/moots/${openId}/close`)
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .expect(403);

    const closed = await request(app)
      .post(`/api/groups/${groupId}/moots/${openId}/close`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(200);
    expect(closed.body.data.moots.find((m) => m.id === openId)?.status).toBe("closed");

    // A closed moot cannot be closed again.
    const closedAgain = await request(app)
      .post(`/api/groups/${groupId}/moots/${openId}/close`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(400);
    expect(closedAgain.body.message).toBe("This moot is already closed.");

    // Complete a second moot, then try to close it.
    const second = await request(app)
      .post(`/api/groups/${groupId}/moots`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ problemId: "consideration" })
      .expect(201);
    const completeId = second.body.data.moots[0].id;
    for (const seat of ["appellant", "respondent", "bench"]) {
      await request(app)
        .put(`/api/groups/${groupId}/moots/${completeId}/seats`)
        .set("Cookie", cookiesA)
        .set(ORIGIN_HEADERS)
        .send({ seat, memberId: "me" })
        .expect(200);
    }
    await request(app)
      .post(`/api/groups/${groupId}/moots/${completeId}/begin`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(200);
    for (let i = 0; i < 4; i += 1) {
      await request(app)
        .post(`/api/groups/${groupId}/moots/${completeId}/turns`)
        .set("Cookie", cookiesA)
        .set(ORIGIN_HEADERS)
        .send({ demoDraft: true })
        .expect(201);
    }
    await request(app)
      .post(`/api/groups/${groupId}/moots/${completeId}/verdict`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ appellantScore: 0, respondentScore: 0, comment: "", demoDraft: true })
      .expect(200);

    const closeComplete = await request(app)
      .post(`/api/groups/${groupId}/moots/${completeId}/close`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(400);
    expect(closeComplete.body.message).toBe("This moot is already complete.");
  });

  it("keeps one open group moot and returns the existing moot on a repeated start", async () => {
    const { app, repos, studentA } = await build();
    const cookiesA = seedSession(repos, studentA);

    const created = await request(app)
      .post("/api/groups")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ name: "Single Open Moot Circle", unitId: "contract" })
      .expect(201);
    const groupId = created.body.data.id;

    const first = await request(app)
      .post(`/api/groups/${groupId}/moots`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ problemId: "consideration" })
      .expect(201);
    expect(first.body.data.moots).toHaveLength(1);
    const openId = first.body.data.moots[0].id;

    const repeated = await request(app)
      .post(`/api/groups/${groupId}/moots`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ problemId: "consideration" })
      .expect(201);
    expect(repeated.body.data.moots).toHaveLength(1);
    expect(repeated.body.data.moots[0].id).toBe(openId);

    const second = await request(app)
      .post(`/api/groups/${groupId}/moots`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ problemId: "unilateral-offer" })
      .expect(400);
    expect(second.body.message).toBe("Finish or close the open moot before you start another.");

    const listed = await request(app)
      .get("/api/groups")
      .set("Cookie", cookiesA)
      .expect(200);
    const group = listed.body.data.find((g) => g.id === groupId);
    expect(group.moots).toHaveLength(1);
    expect(group.moots[0].id).toBe(openId);
    expect(group.moots[0].status).toBe("setup");
  });

  it("lets members leave, owners transfer ownership and delete, and removes the last empty group", async () => {
    const { app, repos, studentA, studentB } = await build();
    const cookiesA = seedSession(repos, studentA);
    const cookiesB = seedSession(repos, studentB);

    const created = await request(app)
      .post("/api/groups")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ name: "Leave Test Circle", unitId: "contract" })
      .expect(201);
    const groupId = created.body.data.id;
    const inviteCode = created.body.data.inviteCode;

    await request(app)
      .post("/api/groups/join")
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .send({ code: inviteCode })
      .expect(200);

    // Non-owner cannot delete
    await request(app)
      .delete(`/api/groups/${groupId}`)
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .expect(403);

    // Owner with other members must transfer ownership before leaving
    await request(app)
      .post(`/api/groups/${groupId}/leave`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(400);

    // Transfer ownership to B, then A can leave
    const transferred = await request(app)
      .post(`/api/groups/${groupId}/transfer-owner`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ memberId: studentB.id })
      .expect(200);
    expect(transferred.body.data.members.find((m) => m.id === "me")?.role).toBe("member");

    await request(app)
      .post(`/api/groups/${groupId}/leave`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(204);
    const listA = await request(app).get("/api/groups").set("Cookie", cookiesA).expect(200);
    expect(listA.body.data).toHaveLength(0);

    // Last member leaving removes the empty group
    await request(app)
      .post(`/api/groups/${groupId}/leave`)
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .expect(204);
    const listB = await request(app).get("/api/groups").set("Cookie", cookiesB).expect(200);
    expect(listB.body.data).toHaveLength(0);

    // Owner can delete a group that still has members
    const second = await request(app)
      .post("/api/groups")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ name: "Delete Test Circle", unitId: "contract" })
      .expect(201);
    await request(app)
      .post("/api/groups/join")
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .send({ code: second.body.data.inviteCode })
      .expect(200);
    await request(app)
      .delete(`/api/groups/${second.body.data.id}`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(204);
    const listAfterDelete = await request(app).get("/api/groups").set("Cookie", cookiesB).expect(200);
    expect(listAfterDelete.body.data).toHaveLength(0);
  });

  it("blocks reopening closed moots, rejects missing reading toggles, and clears setup seats when a member leaves", async () => {
    const { app, repos, studentA, studentB } = await build();
    const cookiesA = seedSession(repos, studentA);
    const cookiesB = seedSession(repos, studentB);

    const created = await request(app)
      .post("/api/groups")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ name: "Audit Circle", unitId: "contract" })
      .expect(201);
    const groupId = created.body.data.id;

    await request(app)
      .post("/api/groups/join")
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .send({ code: created.body.data.inviteCode })
      .expect(200);

    // Toggling a non-existent reading returns 404
    await request(app)
      .put(`/api/groups/${groupId}/reading/does-not-exist`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(404);

    // Start moot, seat studentB as respondent, then studentB leaves -> seat is cleared
    const mootRes = await request(app)
      .post(`/api/groups/${groupId}/moots`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ problemId: "consideration" })
      .expect(201);
    const mootId = mootRes.body.data.moots[0].id;

    await request(app)
      .put(`/api/groups/${groupId}/moots/${mootId}/seats`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ seat: "appellant", memberId: "me" })
      .expect(200);
    await request(app)
      .put(`/api/groups/${groupId}/moots/${mootId}/seats`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ seat: "respondent", memberId: studentB.id })
      .expect(200);
    await request(app)
      .put(`/api/groups/${groupId}/moots/${mootId}/seats`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ seat: "bench", memberId: "me" })
      .expect(200);

    await request(app)
      .post(`/api/groups/${groupId}/leave`)
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .expect(204);

    const afterLeave = await request(app).get("/api/groups").set("Cookie", cookiesA).expect(200);
    expect(afterLeave.body.data[0].moots[0].seats.respondent).toBeUndefined();

    // Fill respondent with A, close the moot, then attempt to begin -> rejected with 400
    await request(app)
      .put(`/api/groups/${groupId}/moots/${mootId}/seats`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ seat: "respondent", memberId: "me" })
      .expect(200);
    await request(app)
      .post(`/api/groups/${groupId}/moots/${mootId}/close`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(200);
    await request(app)
      .post(`/api/groups/${groupId}/moots/${mootId}/begin`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(400);
  });

  it("saves IRAC practice attempts per student, lists them, and allows deletion", async () => {
    const { app, repos, studentA, studentB } = await build();
    const cookiesA = seedSession(repos, studentA);
    const cookiesB = seedSession(repos, studentB);

    const marked = await request(app)
      .post("/api/irac/review")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({
        unitId: "contract",
        questionText: "Advise Mary on whether a promise made after work was completed is binding.",
        answer:
          "The issue is whether the promise is supported by consideration. Under Roscorla v Thomas, past consideration is not good consideration. Applying this to the facts, the promise came after the work was already finished. Therefore, it is not enforceable.",
      })
      .expect(200);
    expect(marked.body.data.attemptId).toBeTruthy();

    const listA = await request(app).get("/api/irac/attempts").set("Cookie", cookiesA).expect(200);
    expect(listA.body.data).toHaveLength(1);
    expect(listA.body.data[0].id).toBe(marked.body.data.attemptId);
    expect(listA.body.data[0].answerText).toContain("Roscorla v Thomas");

    // Isolated from student B
    const listB = await request(app).get("/api/irac/attempts").set("Cookie", cookiesB).expect(200);
    expect(listB.body.data).toHaveLength(0);

    // Student B cannot delete Student A's attempt
    await request(app)
      .delete(`/api/irac/attempts/${marked.body.data.attemptId}`)
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .expect(404);

    // Student A can delete their own attempt
    await request(app)
      .delete(`/api/irac/attempts/${marked.body.data.attemptId}`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(204);

    const listAfter = await request(app).get("/api/irac/attempts").set("Cookie", cookiesA).expect(200);
    expect(listAfter.body.data).toHaveLength(0);
  });

  it("saves in-progress draft submission when closing an active group moot", async () => {
    const { app, repos, studentA } = await build();
    const cookiesA = seedSession(repos, studentA);

    const created = await request(app)
      .post("/api/groups")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ name: "Moot Archive Circle", unitId: "contract" })
      .expect(201);
    const groupId = created.body.data.id;

    const problems = await request(app)
      .get("/api/moot/problems")
      .set("Cookie", cookiesA)
      .expect(200);
    const problemId = problems.body.data[0].id;

    const started = await request(app)
      .post(`/api/groups/${groupId}/moots`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ problemId })
      .expect(201);
    const mootId = started.body.data.moots[0].id;

    for (const seat of ["appellant", "respondent", "bench"]) {
      await request(app)
        .put(`/api/groups/${groupId}/moots/${mootId}/seats`)
        .set("Cookie", cookiesA)
        .set(ORIGIN_HEADERS)
        .send({ seat, memberId: "me" })
        .expect(200);
    }

    await request(app)
      .post(`/api/groups/${groupId}/moots/${mootId}/begin`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(200);

    const closed = await request(app)
      .post(`/api/groups/${groupId}/moots/${mootId}/close`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ draftSubmission: "May it please the court, the burden lies on the party who asserts." })
      .expect(200);

    const moot = closed.body.data.moots.find((m) => m.id === mootId);
    expect(moot.status).toBe("closed");
    expect(moot.turns).toHaveLength(1);
    expect(moot.turns[0].text).toContain("burden lies on the party who asserts");
    expect(moot.turns[0].side).toBe("appellant");
  });

  it("gates turning an AI answer into saved notes to paid plans and admins", async () => {
    const freeUser = userRow({ email: "free@onus.test", subscriptionTier: "FREE" });
    const paidUser = userRow({ email: "paid@onus.test", subscriptionTier: "EXAM_CRUNCH" });
    const adminUser = userRow({ email: "admin@onus.test", role: "ADMIN", subscriptionTier: "FREE" });
    const repos = createFakeRepos({ users: [freeUser, paidUser, adminUser] });
    const seeded = new Map();
    repos.ai = {
      findMessageForUser: async (messageId, userId) => seeded.get(`${userId}:${messageId}`) ?? null,
    };
    const app = createApp({ config, repos, logger: silentLogger() });

    const seedAnswer = async (userId) => {
      const id = randomUUID();
      seeded.set(`${userId}:${id}`, {
        message: {
          id,
          role: "assistant",
          contentMarkdown: "A unilateral offer can be accepted by performing the stipulated conditions.",
          sources: [{ id: "carlill", title: "Carlill v Carbolic Smoke Ball Co", shortLabel: "Carlill, 1893", citation: "[1893] 1 QB 256" }],
        },
      });
      return id;
    };

    const freeCookies = seedSession(repos, freeUser);
    const freeMsgId = await seedAnswer(freeUser.id);
    await request(app)
      .post("/api/library/notes/from-answer")
      .set("Cookie", freeCookies)
      .set(ORIGIN_HEADERS)
      .send({ messageId: freeMsgId })
      .expect(403);

    const paidCookies = seedSession(repos, paidUser);
    const paidMsgId = await seedAnswer(paidUser.id);
    const paidRes = await request(app)
      .post("/api/library/notes/from-answer")
      .set("Cookie", paidCookies)
      .set(ORIGIN_HEADERS)
      .send({ messageId: paidMsgId })
      .expect(201);
    expect(paidRes.body.data.body).toContain("unilateral offer");
    expect(paidRes.body.data.body).toContain("Carlill, 1893");

    const adminCookies = seedSession(repos, adminUser);
    const adminMsgId = await seedAnswer(adminUser.id);
    const adminRes = await request(app)
      .post("/api/library/notes/from-answer")
      .set("Cookie", adminCookies)
      .set(ORIGIN_HEADERS)
      .send({ messageId: adminMsgId })
      .expect(201);
    expect(adminRes.body.data.body).toContain("unilateral offer");
  });
});
