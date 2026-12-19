import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";
import { sha256Hex } from "../src/utils/crypto.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({ corsOrigins: ["http://localhost:3000"] });
const ORIGIN_HEADERS = { Origin: "http://localhost:3000", "X-CSRF-Token": "test-csrf" };

function seedSession(repos, user) {
  const token = `sess-${randomUUID()}`;
  repos._tables.sessions.push({
    id: randomUUID(),
    userId: user.id,
    tokenHash: sha256Hex(token),
    mfaVerifiedAt: new Date(),
    expiresAt: new Date(Date.now() + 3600_000),
    revokedAt: null,
    ipAddress: "127.0.0.1",
    userAgent: "vitest",
    createdAt: new Date(),
    lastUsedAt: new Date(),
  });
  return `${config.sessionCookieName}=${token}; ${config.csrfCookieName}=test-csrf`;
}

describe("Past-paper cached IRAC solutions (Solve with Onus)", () => {
  function setup() {
    const freeStudent = {
      id: "free-pp-1",
      fullName: "Amina Free",
      email: "amina@gmail.com",
      role: "STUDENT",
      studyLevel: "LLB_1",
      planTier: "free",
      subscriptionTier: "FREE",
      dailyCreditsRemaining: 4,
      bonusCredits: 0,
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      mfaEnabled: false,
    };
    const paidStudent = {
      id: "paid-pp-1",
      fullName: "Brian Paid",
      email: "brian@students.ku.ac.ke",
      role: "STUDENT",
      studyLevel: "LLB_2",
      planTier: "exam_pass",
      subscriptionTier: "EXAM_PASS",
      planExpiresAt: new Date(Date.now() + 7 * 86_400_000),
      dailyCreditsRemaining: 25,
      bonusCredits: 0,
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      mfaEnabled: false,
    };
    const adminUser = {
      id: "admin-pp-1",
      fullName: "Lecturer Admin",
      email: "admin@onusai.co.ke",
      role: "ADMIN",
      studyLevel: "LLB_4",
      planTier: "annual_pro",
      subscriptionTier: "ANNUAL_PRO",
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      mfaEnabled: true,
    };

    const repos = createFakeRepos({ users: [freeStudent, paidStudent, adminUser] });
    const papers = new Map([
      [
        "paper-1",
        {
          id: "paper-1",
          title: "Offer & Acceptance Problem",
          question: "Discuss whether A accepted B's offer by post.",
          unitId: "contract",
          authorities: [],
          outline: [],
          cachedIracSolution: null,
          cachedAt: null,
        },
      ],
    ]);
    let cachedHits = 0;

    repos.study.findPastPaperKey = async (id) => papers.get(id) ?? null;
    repos.study.savePastPaperSolution = async (id, sol, at = new Date()) => {
      const p = papers.get(id);
      if (!p) return false;
      p.cachedIracSolution = sol;
      p.cachedAt = at.toISOString();
      return true;
    };
    repos.study.listPastPapers = async () =>
      [...papers.values()].map((p) => ({
        id: p.id,
        title: p.title,
        institution: "JKUAT",
        year: 2025,
        unitId: p.unitId,
        level: "LLB",
        marks: 20,
        question: p.question,
        hasCachedSolution: Boolean(p.cachedIracSolution),
        cachedAt: p.cachedAt,
      }));
    repos.platformUsage = {
      getToday: async () => ({ usageDate: "2026-12-19", externalAiCalls: 0, cachedHits }),
      incrementCachedHits: async (n = 1) => {
        cachedHits += n;
        return { usageDate: "2026-12-19", externalAiCalls: 0, cachedHits };
      },
      incrementExternalCalls: async () => ({ usageDate: "2026-12-19", externalAiCalls: 0, cachedHits }),
    };

    return {
      repos,
      papers,
      freeStudent,
      paidStudent,
      adminUser,
      getCachedHits: () => cachedHits,
      app: createApp({
        config,
        logger: silentLogger(),
        checkDatabase: async () => undefined,
        repos,
      }),
    };
  }

  it("caches verified solution via admin override, serves full at 0 credits to paid, 3-line preview to free, and blocks student override", async () => {
    const { app, repos, freeStudent, paidStudent, adminUser, getCachedHits } = setup();
    const freeCookie = seedSession(repos, freeStudent);
    const paidCookie = seedSession(repos, paidStudent);
    const adminCookie = seedSession(repos, adminUser);

    const sampleSolution = [
      "## Issue",
      "Whether a binding contract was formed upon posting the acceptance letter.",
      "## Rule",
      "Under the postal rule in Adams v Lindsell (1818), acceptance is effective when posted.",
      "## Application",
      "Because A posted a properly addressed letter, acceptance took effect immediately.",
      "## Conclusion",
      "A valid contract exists between A and B.",
    ].join("\n");

    // Student cannot override
    await request(app)
      .put("/api/admin/past-papers/paper-1/solution")
      .set("Cookie", freeCookie)
      .set(ORIGIN_HEADERS)
      .send({ solution: sampleSolution })
      .expect(403);

    // Admin / reviewer overrides cached solution
    const saved = await request(app)
      .put("/api/admin/past-papers/paper-1/solution")
      .set("Cookie", adminCookie)
      .set(ORIGIN_HEADERS)
      .send({ solution: sampleSolution })
      .expect(200);
    expect(saved.body.data.cached).toBe(true);

    // Paid pass student gets full cached solution at 0 credits
    const paidRes = await request(app)
      .post("/api/past-papers/paper-1/solve")
      .set("Cookie", paidCookie)
      .set(ORIGIN_HEADERS)
      .expect(200);
    expect(paidRes.body.data.cached).toBe(true);
    expect(paidRes.body.data.locked).toBe(false);
    expect(paidRes.body.data.creditsCharged).toBe(0);
    expect(paidRes.body.data.solution).toBe(sampleSolution);
    expect(paidStudent.dailyCreditsRemaining).toBe(25);
    expect(getCachedHits()).toBe(1);

    // Free student gets 3-line preview + upgrade message at 0 credits
    const freeRes = await request(app)
      .post("/api/past-papers/paper-1/solve")
      .set("Cookie", freeCookie)
      .set(ORIGIN_HEADERS)
      .expect(200);
    expect(freeRes.body.data.cached).toBe(true);
    expect(freeRes.body.data.locked).toBe(true);
    expect(freeRes.body.data.creditsCharged).toBe(0);
    expect(freeRes.body.data.solution).toBeUndefined();
    expect(freeRes.body.data.preview.split("\n")).toHaveLength(3);
    expect(freeRes.body.data.message).toContain("Exam Pass KES 150");
    expect(freeStudent.dailyCreditsRemaining).toBe(4);
    expect(getCachedHits()).toBe(2);
  });

  it("checks credits (3) on uncached question via deferred deduction", async () => {
    const { repos, freeStudent } = setup();
    const { createStudyService } = await import("../src/services/study.service.js");
    const generateDraftForQuestion = vi.fn(async () => ({
      answerMarkdown:
        "## Issue\nPostal acceptance\n## Rule\nAdams v Lindsell\n## Application\nPosted properly.\n## Conclusion\nBinding.",
      reasoningCheck: "passed",
      status: "draft",
    }));
    const studyService = createStudyService({
      repos,
      getAiService: () => ({ generateDraftForQuestion }),
    });

    const deduct = vi.fn(async () => repos.users.deductCredits(freeStudent.id, 3));
    const res = await studyService.solvePastPaper(freeStudent, "paper-1", {
      creditDeduction: { cost: 3, deferred: true, deduct, refund: async () => freeStudent },
    });

    expect(deduct).toHaveBeenCalledTimes(1);
    expect(generateDraftForQuestion).toHaveBeenCalledTimes(1);
    expect(res.cached).toBe(false);
    expect(res.savedToCache).toBe(true);
    expect(res.creditsCharged).toBe(3);
    expect(freeStudent.dailyCreditsRemaining).toBe(1);

    // Next call hits cache without calling LLM again
    const second = await studyService.solvePastPaper(freeStudent, "paper-1");
    expect(generateDraftForQuestion).toHaveBeenCalledTimes(1);
    expect(second.cached).toBe(true);
    expect(second.locked).toBe(true);
  });
});
