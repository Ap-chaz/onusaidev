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
    email: "lecturer@onus.test",
    passwordHash: "",
    fullName: "Advocate Grace Otieno",
    role: "LECTURER",
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    institutionId: null,
    studyLevel: "LLB_3",
    language: "EN",
    lowDataMode: false,
    subscriptionTier: "INSTITUTIONAL",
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
  const token = `lec-session-${randomUUID()}`;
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

async function build() {
  const passwordHash = await hashPassword(PASSWORD);
  const lecturer = userRow({ email: "lecturer@onus.test", role: "LECTURER", passwordHash });
  const student = userRow({
    email: "student@onus.test",
    fullName: "Wanjiku Kamau",
    role: "STUDENT",
    passwordHash,
  });
  const admin = userRow({
    email: "admin@onus.test",
    fullName: "Amani Mwangi",
    role: "ADMIN",
    passwordHash,
    mfaEnabled: true,
  });

  const classId = randomUUID();
  const draftExamId = randomUUID();
  const releasedExamId = randomUUID();
  const subId = randomUUID();
  const draftAssignId = randomUUID();
  const pubAssignId = randomUUID();

  const repos = createFakeRepos({
    users: [lecturer, student, admin],
    caseBriefs: [
      {
        id: "carlill",
        caseName: "Carlill v Carbolic Smoke Ball Co",
        citation: "[1893] 1 QB 256",
        court: "CA",
        year: 1893,
        unitId: "contract",
        facts: "Advert",
        proceduralHistory: "Appeal",
        issues: ["Offer"],
        holding: "Binding",
        ratioDecidendi: "Unilateral offer",
        statutesAndCasesCited: [],
        sourceUrl: "https://www.bailii.org/",
        treatmentStatus: "good_law",
        lastCheckedAt: "2026-11-24",
      },
    ],
    briefEndorsements: {},
    pastPapers: [
      {
        id: "p1",
        title: "Past consideration",
        institution: "UoN",
        year: 2024,
        unitId: "contract",
        level: "LLB",
        marks: 20,
        question: "Question",
        key: { authorities: [], outline: [] },
      },
    ],
    lecturerClasses: [
      {
        id: classId,
        name: "LLB 3 Contract",
        unitId: "contract",
        institution: "University of Nairobi",
        joinCode: "CNTR-1001",
        archived: false,
        createdAt: new Date().toISOString(),
        students: [
          {
            id: "s1",
            label: "Achieng Otieno",
            email: "achieng@student.test",
            sharesData: true,
            status: "active",
            masteryPct: 72,
            lastActiveAt: new Date().toISOString(),
          },
          {
            id: "s2",
            label: "Student 02",
            email: "secret@student.test",
            sharesData: false,
            status: "active",
            masteryPct: 50,
            lastActiveAt: new Date().toISOString(),
          },
        ],
      },
    ],
    lecturerAssignments: [
      {
        id: draftAssignId,
        classId,
        title: "Draft task",
        instructions: "",
        unitId: "contract",
        caseIds: [],
        statutes: [],
        readingList: [],
        dueAt: new Date(Date.now() + 86_400_000).toISOString(),
        releaseAt: new Date().toISOString(),
        latePolicy: "closed",
        status: "draft",
        started: 0,
        completed: 0,
      },
      {
        id: pubAssignId,
        classId,
        title: "Published task",
        instructions: "",
        unitId: "contract",
        caseIds: [],
        statutes: [],
        readingList: [],
        dueAt: new Date(Date.now() + 86_400_000).toISOString(),
        releaseAt: new Date().toISOString(),
        latePolicy: "closed",
        status: "published",
        started: 1,
        completed: 1,
      },
    ],
    lecturerExams: [
      {
        id: draftExamId,
        classId,
        title: "Draft CAT",
        durationMins: 60,
        paperIds: ["p1"],
        custom: [],
        totalMarks: 20,
        status: "draft",
        scores: [],
      },
      {
        id: releasedExamId,
        classId,
        title: "Released CAT",
        durationMins: 60,
        paperIds: ["p1"],
        custom: [],
        totalMarks: 20,
        status: "released",
        scores: [15],
      },
    ],
    lecturerSubmissions: [
      {
        id: subId,
        classId,
        studentLabel: "Achieng Otieno",
        kind: "irac",
        prompt: "Past consideration",
        answer: "Issue...",
        aiMark: 14,
        maxMark: 20,
        aiComment: "Good",
        submittedAt: new Date().toISOString(),
      },
    ],
  });

  const app = createApp({
    config,
    logger: silentLogger(),
    checkDatabase: async () => undefined,
    repos,
  });

  return {
    app,
    repos,
    lecturer,
    student,
    admin,
    classId,
    draftExamId,
    releasedExamId,
    subId,
    draftAssignId,
    pubAssignId,
  };
}

describe("Phase 5C Lecturer Portal API", () => {
  it("enforces role permissions and blocks students and unverified admins", async () => {
    const { app, repos, lecturer, student, admin } = await build();

    await request(app).get("/api/lecturer/overview").expect(401);

    const studentCookies = seedSession(repos, student);
    await request(app).get("/api/lecturer/overview").set("Cookie", studentCookies).expect(403);
    await request(app).get("/api/lecturer/classes").set("Cookie", studentCookies).expect(403);

    const unverifiedAdmin = seedSession(repos, admin, { mfaVerified: false });
    await request(app).get("/api/lecturer/overview").set("Cookie", unverifiedAdmin).expect(403);

    const lecturerCookies = seedSession(repos, lecturer);
    await request(app).get("/api/lecturer/overview").set("Cookie", lecturerCookies).expect(200);

    // Lecturers still cannot upload to Onus Academic Library (admin-only)
    await request(app)
      .post("/api/admin/library/materials")
      .set("Cookie", lecturerCookies)
      .set(ORIGIN_HEADERS)
      .expect(403);
  });

  it("lists corpus chunks for review and blocks students", async () => {
    const { app, repos, lecturer, student } = await build();
    await repos.lecturer.replaceDocumentChunks("doc-1", {
      sourceFile: "notes.pdf",
      status: "verbatim",
      chunks: [
        { pageNumber: 1, chunkOrder: 0, content: "Verbatim page one text." },
        { pageNumber: 2, chunkOrder: 1, content: "Verbatim page two text." },
      ],
    });
    const cookies = seedSession(repos, lecturer);
    const res = await request(app)
      .get("/api/lecturer/documents/doc-1/chunks")
      .set("Cookie", cookies)
      .expect(200);
    expect(res.body.data.map((c) => c.chunkOrder)).toEqual([0, 1]);
    expect(res.body.data[1]).toMatchObject({
      pageNumber: 2,
      sourceFile: "notes.pdf",
      content: "Verbatim page two text.",
      status: "verbatim",
    });
    const studentCookies = seedSession(repos, student);
    await request(app)
      .get("/api/lecturer/documents/doc-1/chunks")
      .set("Cookie", studentCookies)
      .expect(403);
  });

  it("redacts emails for opted-out students and manages classes", async () => {
    const { app, repos, lecturer, classId } = await build();
    const cookies = seedSession(repos, lecturer);

    const res = await request(app).get("/api/lecturer/classes").set("Cookie", cookies).expect(200);
    const cls = res.body.data.find((c) => c.id === classId);
    expect(cls.students.find((s) => s.id === "s1").email).toBe("achieng@student.test");
    expect(cls.students.find((s) => s.id === "s2").email).toBeUndefined();

    const created = await request(app)
      .post("/api/lecturer/classes")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ name: "Criminal Law", unitId: "criminal" })
      .expect(201);
    expect(created.body.data.joinCode).toMatch(/^CRIM-\d{4}$/);

    await request(app)
      .post(`/api/lecturer/classes/${classId}/students/s1`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ action: "mute" })
      .expect(200);
    expect(repos._tables.auditLogs.some((a) => a.action === "class.student.mute")).toBe(true);
  });

  it("validates assignments, exams, marking, and CSV export", async () => {
    const { app, repos, lecturer, classId, draftExamId, releasedExamId, subId, draftAssignId, pubAssignId } =
      await build();
    const cookies = seedSession(repos, lecturer);

    // Due date before release date -> 400
    await request(app)
      .post("/api/lecturer/v2/assignments")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({
        classId,
        title: "Invalid dates",
        unitId: "contract",
        dueAt: "2026-12-01T00:00:00.000Z",
        releaseAt: "2026-12-10T00:00:00.000Z",
      })
      .expect(400);

    // Cannot nudge draft assignment
    await request(app)
      .post(`/api/lecturer/v2/assignments/${draftAssignId}/nudge`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .expect(400);

    const nudged = await request(app)
      .post(`/api/lecturer/v2/assignments/${pubAssignId}/nudge`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .expect(200);
    expect(nudged.body.data.notified).toBe(1); // 2 active students - 1 completed

    // Cannot edit a released exam
    await request(app)
      .put("/api/lecturer/exams")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({
        id: releasedExamId,
        classId,
        title: "Edited",
        durationMins: 60,
        paperIds: ["p1"],
        custom: [],
      })
      .expect(400);

    const released = await request(app)
      .post(`/api/lecturer/exams/${draftExamId}/release`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .expect(200);
    expect(released.body.data.status).toBe("released");

    // Marking validates range
    await request(app)
      .post(`/api/lecturer/submissions/${subId}/mark`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ mark: 25, comment: "Too high" })
      .expect(400);

    const marked = await request(app)
      .post(`/api/lecturer/submissions/${subId}/mark`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ mark: 16, comment: "Solid IRAC" })
      .expect(200);
    expect(marked.body.data.lecturerMark).toBe(16);

    const csv = await request(app)
      .get(`/api/lecturer/submissions/export?classId=${classId}`)
      .set("Cookie", cookies)
      .expect(200);
    expect(csv.body.data).toContain("Solid IRAC");
  });

  it("reviews briefs (updating student endorsements) and submits materials for admin review", async () => {
    const { app, repos, lecturer, classId } = await build();
    const cookies = seedSession(repos, lecturer);

    // Non-approval requires note
    await request(app)
      .post("/api/lecturer/brief-reviews/carlill")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ status: "changes_requested", note: "" })
      .expect(400);

    await request(app)
      .post("/api/lecturer/brief-reviews/carlill")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ status: "approved", note: "Checked against [1893] 1 QB 256" })
      .expect(200);

    // Student-facing briefs now include the lecturer endorsement
    const briefs = await request(app).get("/api/briefs").set("Cookie", cookies).expect(200);
    expect(briefs.body.data[0].reviewedBy).toContain("Advocate Grace Otieno");

    const mat = await request(app)
      .post("/api/lecturer/materials")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ classId, title: "Week 7 notes.pdf" })
      .expect(201);
    const submitted = await request(app)
      .post(`/api/lecturer/materials/${mat.body.data.id}/submit`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .expect(200);
    expect(submitted.body.data.status).toBe("sent_to_admin");
    expect(repos._tables.auditLogs.some((a) => a.action === "material.submit")).toBe(true);
  });
});
