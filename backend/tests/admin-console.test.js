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
    fullName: "Test Student",
    role: "STUDENT",
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    institutionId: null,
    studyLevel: "LLB_1",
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
  const token = `console-session-${randomUUID()}`;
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
  const instId = randomUUID();
  const admin = userRow({
    email: "admin@onus.test",
    fullName: "Amani Mwangi",
    role: "ADMIN",
    passwordHash,
    mfaEnabled: true,
  });
  const lecturer = userRow({
    email: "lecturer@onus.test",
    fullName: "Advocate Grace Otieno",
    role: "LECTURER",
    passwordHash,
    institutionId: instId,
  });
  const student = userRow({
    email: "student@onus.test",
    fullName: "Wanjiku Kamau",
    role: "STUDENT",
    passwordHash,
    institutionId: instId,
  });
  const flagId = randomUUID();

  const repos = createFakeRepos({
    users: [admin, lecturer, student],
    corpusDocuments: [
      {
        id: "carlill",
        title: "Carlill v Carbolic Smoke Ball Co",
        type: "case",
        unitId: "contract",
        citation: "[1893] 1 QB 256",
        courtOrBody: "Court of Appeal",
        year: 1893,
        licenceNote: "Public domain",
        chunkCount: 7,
        lastCheckedAt: "2026-01-10",
        status: "indexed",
        treatment: "good_law",
        history: [{ at: new Date().toISOString(), actor: "Corpus team", change: "Indexed." }],
      },
      {
        id: "cap23",
        title: "Law of Contract Act (Cap. 23)",
        type: "statute",
        unitId: "contract",
        citation: "Cap. 23",
        courtOrBody: "Parliament of Kenya",
        year: 2012,
        licenceNote: "Open legislation",
        chunkCount: 9,
        lastCheckedAt: "2026-01-10",
        status: "indexed",
        history: [{ at: new Date().toISOString(), actor: "Corpus team", change: "Indexed." }],
      },
    ],
    syncLogs: [
      {
        id: randomUUID(),
        ranAt: new Date().toISOString(),
        status: "success",
        added: 2,
        updated: 1,
        note: "Initial sync completed.",
      },
    ],
    flags: [
      {
        id: flagId,
        messageId: "m1",
        question: "Explain unilateral offers under Carlill",
        answerPreview: "A unilateral offer can be accepted by performance...",
        reason: "missing_kenyan_authority",
        studentNotes: "Check Kenyan reception statute.",
        status: "open",
        createdAt: new Date().toISOString(),
      },
    ],
    evalCases: [
      {
        id: "suite-carlill",
        question: "Explain unilateral offers in Carlill",
        unitId: "contract",
        expected: "carlill",
        matchKeywords: "carlill",
        origin: "suite",
      },
      {
        id: "refuse-2099",
        question: "What did Imaginary Case 2099 decide?",
        unitId: "constitutional",
        expected: "not_found",
        matchKeywords: "imaginary case 2099",
        origin: "suite",
      },
    ],
    dailyUsage: [
      { date: "2026-12-09", queries: 100, cached: 40, spendKes: 480 },
      { date: "2026-12-10", queries: 120, cached: 60, spendKes: 480 },
    ],
  });

  repos._tables.institutions.push({
    id: instId,
    name: "University of Nairobi",
    slug: "university-of-nairobi",
    country: "Kenya",
    createdAt: new Date(),
  });

  const sentEmails = [];
  const app = createApp({
    config,
    logger: silentLogger(),
    checkDatabase: async () => undefined,
    repos,
    mailer: {
      async send(msg) {
        sentEmails.push(msg);
      },
    },
  });

  return { app, repos, admin, lecturer, student, instId, flagId, sentEmails };
}

describe("Phase 5A Admin Console API", () => {
  it("enforces authentication, roles, and admin MFA on console routes", async () => {
    const { app, repos, admin, lecturer, student, flagId } = await build();

    await request(app).get("/api/admin/documents").expect(401);

    const studentCookies = seedSession(repos, student);
    await request(app).get("/api/admin/documents").set("Cookie", studentCookies).expect(403);
    await request(app).get("/api/admin/flags").set("Cookie", studentCookies).expect(403);

    const unverifiedAdmin = seedSession(repos, admin, { mfaVerified: false });
    await request(app).get("/api/admin/documents").set("Cookie", unverifiedAdmin).expect(403);
    await request(app).get("/api/admin/flags").set("Cookie", unverifiedAdmin).expect(403);

    const lecturerCookies = seedSession(repos, lecturer, { mfaVerified: false });
    await request(app).get("/api/admin/documents").set("Cookie", lecturerCookies).expect(403);
    await request(app).get("/api/admin/eval").set("Cookie", lecturerCookies).expect(403);
    await request(app).get("/api/admin/usage").set("Cookie", lecturerCookies).expect(403);

    // Lecturers can review flagged answers on staff triage endpoints
    await request(app).get("/api/admin/flags").set("Cookie", lecturerCookies).expect(200);
    await request(app).get("/api/admin/flags/assignees").set("Cookie", lecturerCookies).expect(200);
    await request(app)
      .patch(`/api/admin/flags/${flagId}`)
      .set("Cookie", lecturerCookies)
      .set(ORIGIN_HEADERS)
      .send({ status: "resolved", reviewerNote: "Lecturer checked" })
      .expect(200);
  });

  it("manages corpus documents, validation rules, history, and audit trail", async () => {
    const { app, repos, admin } = await build();
    const cookies = seedSession(repos, admin);

    const list = await request(app).get("/api/admin/documents").set("Cookie", cookies).expect(200);
    expect(list.body.data).toHaveLength(2);

    const created = await request(app)
      .post("/api/admin/documents")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({
        title: "Mrao Ltd v First American Bank",
        type: "case",
        unitId: "civil-litigation",
        citation: "[2003] eKLR",
        courtOrBody: "Court of Appeal of Kenya",
        year: 2003,
        licenceNote: "Kenya Law open judgment",
        sourceUrl: "https://new.kenyalaw.org/mrao",
      })
      .expect(201);
    expect(created.body.data.status).toBe("pending_review");
    expect(created.body.data.history[0].change).toBe("Added for review.");

    // Rejects setting treatment on a statute
    await request(app)
      .patch("/api/admin/documents/cap23")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ treatment: "good_law" })
      .expect(400);

    // Updates case treatment (`followed`, `distinguished`) + retired status + note
    const updated = await request(app)
      .patch("/api/admin/documents/carlill")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ treatment: "followed", status: "retired", markChecked: true, note: "Verified in UK/KE syllabus" })
      .expect(200);
    expect(updated.body.data.treatment).toBe("followed");
    expect(updated.body.data.status).toBe("retired");
    expect(updated.body.data.history[0].change).toContain("treatment set to followed");
    expect(updated.body.data.history[0].change).toContain("Verified in UK/KE syllabus");

    const constitutionDoc = await request(app)
      .post("/api/admin/documents")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({
        title: "Constitution of Kenya",
        type: "constitution",
        unitId: "constitutional",
        citation: "Constitution of Kenya, 2010",
        courtOrBody: "Parliament of Kenya",
        year: 2010,
        licenceNote: "Public domain",
      })
      .expect(201);
    expect(constitutionDoc.body.data.type).toBe("constitution");

    expect(repos._tables.auditLogs.some((a) => a.action === "document.add")).toBe(true);
    expect(repos._tables.auditLogs.some((a) => a.action === "document.update")).toBe(true);
  });

  it("syncs admin console corpus saves into legal_sources", async () => {
    const { app, repos, admin } = await build();
    const cookies = seedSession(repos, admin);
    const listIds = async () => (await repos.study.listSources()).map((s) => s.id);

    const created = await request(app)
      .post("/api/admin/documents")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({
        title: "New Admin Case",
        type: "case",
        unitId: "contract",
        citation: "[2024] eKLR",
        courtOrBody: "High Court of Kenya",
        year: 2024,
        licenceNote: "Kenya Law open judgment",
      })
      .expect(201);
    const id = created.body.data.id;

    // Pending review documents are not written to legal_sources.
    expect(await listIds()).not.toContain(id);

    // Marking the document indexed writes a verified legal source.
    await request(app)
      .patch(`/api/admin/documents/${id}`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ status: "indexed" })
      .expect(200);
    let source = (await repos.study.listSources()).find((s) => s.id === id);
    expect(source).toBeTruthy();
    expect(source.verified).toBe(true);
    expect(source.reviewStatus).toBe("verified");
    expect(source.treatmentStatus).toBe("good_law");
    expect(source.title).toBe("New Admin Case");

    // Add a stale note, then change treatment: status and note stay in step.
    await repos.study.upsertLegalSourceFromDocument({
      ...(await repos.adminConsole.findDocumentById(id)),
      treatmentNote: "Stale note",
    });
    await request(app)
      .patch(`/api/admin/documents/${id}`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ treatment: "distinguished" })
      .expect(200);
    source = (await repos.study.listSources()).find((s) => s.id === id);
    expect(source.treatmentStatus).toBe("distinguished");
    expect(source.treatmentNote).toBeUndefined();

    // Retiring the document removes it from legal_sources.
    await request(app)
      .patch(`/api/admin/documents/${id}`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ status: "retired" })
      .expect(200);
    expect(await listIds()).not.toContain(id);

    // Deleting a document removes it and its legal source row.
    await request(app)
      .patch(`/api/admin/documents/${id}`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ status: "indexed" })
      .expect(200);
    expect(await listIds()).toContain(id);
    await request(app)
      .delete(`/api/admin/documents/${id}`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .expect(204);
    expect(await listIds()).not.toContain(id);
    const docs = await request(app).get("/api/admin/documents").set("Cookie", cookies).expect(200);
    expect(docs.body.data.map((d) => d.id)).not.toContain(id);
    expect(repos._tables.auditLogs.some((a) => a.action === "document.delete")).toBe(true);
  });

  it("reviews flags, adds them to evals, and persists evaluation history", async () => {
    const { app, repos, admin, lecturer, flagId } = await build();
    const cookies = seedSession(repos, admin);

    // Assigning an open flag before writing a reviewer note is allowed (FlagQueue sends reviewerNote: "")
    const assigned = await request(app)
      .patch(`/api/admin/flags/${flagId}`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ status: "open", reviewerNote: "", assigneeId: lecturer.id })
      .expect(200);
    expect(assigned.body.data.assigneeName).toBe("Advocate Grace Otieno");

    const reviewed = await request(app)
      .patch(`/api/admin/flags/${flagId}`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({
        status: "resolved",
        reviewerNote: "Added Cap. 23 cross-reference",
        classification: "ai_error",
        assigneeId: lecturer.id,
        addToEval: true,
      })
      .expect(200);
    expect(reviewed.body.data.status).toBe("resolved");
    expect(reviewed.body.data.assigneeName).toBe("Advocate Grace Otieno");
    expect(reviewed.body.data.addedToEval).toBe(true);

    const run = await request(app)
      .post("/api/admin/eval/run")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .expect(201);
    expect(run.body.data.total).toBe(3); // 2 suite cases + 1 flagged case added above
    expect(run.body.data.passed).toBe(3);
    expect(run.body.data.passRate).toBe(100);

    const hist = await request(app).get("/api/admin/eval/history").set("Cookie", cookies).expect(200);
    expect(hist.body.data).toHaveLength(1);
  });

  it("invites users relationally, prevents duplicates, and updates usage & institutions", async () => {
    const { app, repos, admin, instId, sentEmails } = await build();
    const cookies = seedSession(repos, admin);

    const invited = await request(app)
      .post("/api/admin/users")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({
        name: "Dr. Peter Mwangi",
        email: "peter@ksl.ac.ke",
        role: "lecturer",
        institution: "Kenya School of Law",
      })
      .expect(201);
    expect(invited.body.user.role).toBe("lecturer");
    expect(invited.body.user.institution).toBe("Kenya School of Law");
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].text).toContain("/reset-password?token=");

    await request(app)
      .post("/api/admin/users")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({
        name: "Duplicate",
        email: "PETER@ksl.ac.ke",
        role: "student",
        institution: "",
      })
      .expect(409);

    await request(app)
      .patch("/api/admin/usage/settings")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ dailyBudgetKes: 50 })
      .expect(400);

    await request(app)
      .patch("/api/admin/usage/settings")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ dailyBudgetKes: 10000, studentDailyLimit: 30 })
      .expect(200);

    const usage = await request(app).get("/api/admin/usage").set("Cookie", cookies).expect(200);
    expect(usage.body.data.budgetUsedPct).toBe(5); // 480 / 10000 = 4.8 -> 5%
    expect(usage.body.data.daily).toHaveLength(2);

    // Reject seat limit below active members (1 student + 1 lecturer = 2 in UoN)
    await request(app)
      .patch(`/api/admin/institutions/${instId}`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ seatLimit: 1 })
      .expect(400);

    const updatedInst = await request(app)
      .patch(`/api/admin/institutions/${instId}`)
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ plan: "campus", seatLimit: 250, status: "active" })
      .expect(200);
    expect(updatedInst.body.data.plan).toBe("campus");
    expect(updatedInst.body.data.seatLimit).toBe(250);
  });
});
