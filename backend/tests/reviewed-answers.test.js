import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { runDraftBatch } from "../scripts/draft-reviewed-answers.js";
import { createApp } from "../src/app.js";
import { createAiProvider } from "../src/integrations/ai-provider.js";
import { hashQuestionText } from "../src/repositories/ai.repository.js";
import { createAiService } from "../src/services/ai.service.js";
import { sha256Hex } from "../src/utils/crypto.js";
import { hashPassword } from "../src/utils/password.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({ corsOrigins: ["http://localhost:3000"] });
const ORIGIN_HEADERS = { Origin: "http://localhost:3000", "X-CSRF-Token": "test-csrf" };

function seedSession(repos, user, mfaVerifiedAt = new Date()) {
  const token = `sess-${randomUUID()}`;
  repos._tables.sessions.push({
    id: randomUUID(),
    userId: user.id,
    tokenHash: sha256Hex(token),
    expiresAt: new Date(Date.now() + 60 * 60_000),
    revokedAt: null,
    mfaVerifiedAt,
    ipAddress: "127.0.0.1",
    userAgent: "vitest",
    createdAt: new Date(),
    lastUsedAt: new Date(),
  });
  return `onus.sid=${token}; onus.csrf=test-csrf`;
}

async function setup() {
  const passwordHash = await hashPassword("correct horse battery staple");
  const student = {
    id: randomUUID(),
    email: "student@onus.test",
    passwordHash,
    fullName: "Amina Wanjiku",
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
  };
  const admin = {
    ...student,
    id: randomUUID(),
    email: "admin@onus.test",
    fullName: "Adv. Peter Kamau",
    role: "ADMIN",
    mfaEnabled: true,
  };

  const repos = createFakeRepos({
    users: [student, admin],
    legalSources: [
      {
        id: "carlill",
        title: "Carlill v Carbolic Smoke Ball Co",
        shortLabel: "Carlill",
        unitId: "contract",
        type: "case",
        citation: "[1893] 1 QB 256",
        year: 1893,
        paragraphRef: "Unilateral offer",
        excerpt: "A unilateral offer to the world can be accepted by performance.",
        principle: "Unilateral offer accepted by performance.",
        ratio: "Performance of the specified condition is acceptance.",
        sourceUrl: "https://new.kenyalaw.org/",
        verified: true,
        treatmentStatus: "followed",
        lastCheckedAt: "2026-12-12",
      },
    ],
  });

  const logger = silentLogger();
  const aiProvider = createAiProvider({ config, logger });
  const aiService = createAiService({ repos, aiProvider, logger });
  const app = createApp({
    config,
    logger,
    checkDatabase: async () => {},
    repos,
  });

  return {
    repos,
    aiService,
    app,
    student,
    admin,
    studentCookie: seedSession(repos, student),
    adminCookie: seedSession(repos, admin),
  };
}

describe("Reviewed answers workflow", () => {
  it("serves approved rows with Reviewed by, and skips draft/held/needs_fix rows so live RAG runs", async () => {
    const { repos, aiService, student } = await setup();

    const qApproved = "What is a unilateral offer in Carlill?";
    await repos.ai.upsertReviewedAnswerDraft({
      questionId: "q-approved",
      questionHash: hashQuestionText(qApproved),
      questionText: qApproved,
      unitId: "contract",
      status: "draft",
      answerMarkdown: "Initial draft answer",
      sources: ["carlill"],
      reasoningCheck: "passed",
      gaps: [],
      modelUsed: "test-model",
    });
    const savedApproved = await repos.ai.findReviewedAnswerByQuestionId("q-approved");
    await repos.ai.approveReviewedAnswer({ id: savedApproved.id, approvedBy: "Adv. Peter Kamau" });
    savedApproved.correctedAnswerMarkdown = "Corrected approved answer";
    repos.ai._reviewedAnswers.set(savedApproved.id, {
      ...savedApproved,
      status: "approved",
      approvedBy: "Adv. Peter Kamau",
      correctedAnswerMarkdown: "Corrected approved answer",
    });

    const resApproved = await aiService.askTutor(student, {
      unitId: "contract",
      mode: "exam_answer",
      question: qApproved,
    });
    expect(resApproved.assistantMessage.contentMarkdown).toBe("Corrected approved answer");
    expect(resApproved.assistantMessage.verification.reviewStatus).toBe("reviewed");
    expect(resApproved.assistantMessage.verification.reviewedBy).toBe("Adv. Peter Kamau");

    const qDraft = "Explain Carlill unilateral offer acceptance.";
    await repos.ai.upsertReviewedAnswerDraft({
      questionId: "q-draft",
      questionHash: hashQuestionText(qDraft),
      questionText: qDraft,
      unitId: "contract",
      status: "draft",
      answerMarkdown: "Draft answer text",
      sources: ["carlill"],
      reasoningCheck: "passed",
      gaps: [],
      modelUsed: "test-model",
    });
    const resDraft = await aiService.askTutor(student, {
      unitId: "contract",
      mode: "exam_answer",
      question: qDraft,
    });
    expect(resDraft.assistantMessage.contentMarkdown).not.toBe("Draft answer text");
    expect(resDraft.assistantMessage.verification.reviewedBy).toBeUndefined();

    const qHeld = "Explain Carlill and quantum escrow?";
    await repos.ai.upsertReviewedAnswerDraft({
      questionId: "q-held",
      questionHash: hashQuestionText(qHeld),
      questionText: qHeld,
      unitId: "contract",
      status: "held",
      answerMarkdown: "HELD SHOULD NEVER BE SERVED",
      sources: ["carlill"],
      reasoningCheck: "partial",
      gaps: ["quantum_escrow"],
      modelUsed: "test-model",
    });
    const resHeld = await aiService.askTutor(student, {
      unitId: "contract",
      mode: "exam_answer",
      question: qHeld,
    });
    expect(resHeld.assistantMessage.contentMarkdown).not.toBe("HELD SHOULD NEVER BE SERVED");

    const qNeedsFix = "Explain Carlill smoke ball deposit.";
    await repos.ai.upsertReviewedAnswerDraft({
      questionId: "q-needs-fix",
      questionHash: hashQuestionText(qNeedsFix),
      questionText: qNeedsFix,
      unitId: "contract",
      status: "needs_fix",
      answerMarkdown: "WRONG NEEDS FIX ANSWER",
      sources: ["carlill"],
      reasoningCheck: "passed",
      gaps: [],
      modelUsed: "test-model",
    });
    const resNeedsFix = await aiService.askTutor(student, {
      unitId: "contract",
      mode: "exam_answer",
      question: qNeedsFix,
    });
    expect(resNeedsFix.assistantMessage.contentMarkdown).not.toBe("WRONG NEEDS FIX ANSWER");
  });

  it("draft script is resumable and never overwrites approved rows", async () => {
    const { repos, aiService } = await setup();

    const questions = [
      { id: "pp-1", unitId: "contract", question: "Explain Carlill v Carbolic Smoke Ball Co." },
      { id: "pp-2", unitId: "contract", question: "Explain an imaginary 2099 Mars statute." },
    ];

    // Pre-approve pp-1
    await repos.ai.upsertReviewedAnswerDraft({
      questionId: "pp-1",
      questionText: questions[0].question,
      unitId: "contract",
      status: "draft",
      answerMarkdown: "APPROVED HUMAN ANSWER",
      sources: ["carlill"],
      reasoningCheck: "passed",
      gaps: [],
      modelUsed: "test-model",
    });
    const pp1 = await repos.ai.findReviewedAnswerByQuestionId("pp-1");
    await repos.ai.approveReviewedAnswer({ id: pp1.id, approvedBy: "Adv. Peter Kamau" });

    const first = await runDraftBatch({ questions, aiRepo: repos.ai, aiService, log: () => {} });
    expect(first.counts.skipped).toBe(1);
    expect(first.counts.held).toBe(1);

    const pp1After = await repos.ai.findReviewedAnswerByQuestionId("pp-1");
    expect(pp1After.status).toBe("approved");
    expect(pp1After.answerMarkdown).toBe("APPROVED HUMAN ANSWER");

    // Re-running skips both (resumable)
    const second = await runDraftBatch({ questions, aiRepo: repos.ai, aiService, log: () => {} });
    expect(second.counts.skipped).toBe(2);
    expect(second.counts.draft).toBe(0);
    expect(second.counts.held).toBe(0);
  });

  it("enforces admin-only access, flagging to corpus_suggestions, redraft returning to draft, and bulk approve", async () => {
    const { repos, app, studentCookie, adminCookie } = await setup();

    const row = await repos.ai.upsertReviewedAnswerDraft({
      questionId: "pp-admin-1",
      questionText: "Explain Carlill v Carbolic Smoke Ball Co.",
      unitId: "contract",
      status: "draft",
      answerMarkdown: "Draft answer",
      sources: ["carlill"],
      reasoningCheck: "passed",
      gaps: [],
      modelUsed: "test-model",
    });

    // Student blocked (403)
    const studentRes = await request(app)
      .get("/api/admin/reviewed-answers")
      .set("Cookie", studentCookie);
    expect(studentRes.status).toBe(403);

    // Admin lists
    const listRes = await request(app)
      .get("/api/admin/reviewed-answers")
      .set("Cookie", adminCookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.counts.total).toBe(1);

    // Flag as wrong -> needs_fix + corpus_suggestions
    const flagRes = await request(app)
      .post(`/api/admin/reviewed-answers/${row.id}/flag`)
      .set(ORIGIN_HEADERS)
      .set("Cookie", adminCookie)
      .send({
        reviewerNote: "Clarify that £1000 deposit showed intention to be bound.",
        doctrineTopic: "unilateral_offer",
      });
    expect(flagRes.status).toBe(200);
    expect(flagRes.body.item.status).toBe("needs_fix");

    const sugRes = await request(app)
      .get("/api/admin/corpus-suggestions")
      .set("Cookie", adminCookie);
    expect(sugRes.status).toBe(200);
    expect(sugRes.body.items).toHaveLength(1);
    expect(sugRes.body.items[0].doctrineTopic).toBe("unilateral_offer");

    // Redraft -> returns to 'draft' (never approved)
    const redraftRes = await request(app)
      .post(`/api/admin/reviewed-answers/${row.id}/redraft`)
      .set(ORIGIN_HEADERS)
      .set("Cookie", adminCookie)
      .send({});
    expect(redraftRes.status).toBe(200);
    expect(redraftRes.body.item.status).toBe("draft");

    // CSV export
    const csvRes = await request(app)
      .get("/api/admin/reviewed-answers/export.csv")
      .set("Cookie", adminCookie);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers["content-type"]).toContain("text/csv");

    // Bulk approve with explicit confirmation
    const bulkRes = await request(app)
      .post("/api/admin/reviewed-answers/bulk-approve")
      .set(ORIGIN_HEADERS)
      .set("Cookie", adminCookie)
      .send({ unitId: "contract", status: "draft", confirmed: true, expectedCount: 1 });
    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.approvedCount).toBe(1);

    // Undo the last bulk approval: puts the batch back to draft
    const undo = await request(app)
      .post("/api/admin/reviewed-answers/bulk-approve/revert")
      .set(ORIGIN_HEADERS)
      .set("Cookie", adminCookie);
    expect(undo.status).toBe(200);
    expect(undo.body.revertedCount).toBe(1);

    // A stale count is refused and approves nothing
    const stale = await request(app)
      .post("/api/admin/reviewed-answers/bulk-approve")
      .set(ORIGIN_HEADERS)
      .set("Cookie", adminCookie)
      .send({ unitId: "contract", status: "draft", confirmed: true, expectedCount: 99 });
    expect(stale.status).toBe(409);
    expect(stale.body.error?.message ?? stale.body.message).toMatch(/Nothing was approved/);
  });
});
