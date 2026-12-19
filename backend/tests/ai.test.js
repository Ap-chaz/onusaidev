import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { createAiProvider } from "../src/integrations/ai-provider.js";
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
  const token = `ai-session-${randomUUID()}`;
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
  const studentA = userRow({ email: "wanjiku@onus.test", passwordHash });
  const studentB = userRow({ email: "brian@onus.test", fullName: "Brian Odhiambo", passwordHash });

  const repos = createFakeRepos({
    users: [studentA, studentB],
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
        excerpt: "A unilateral offer to the world can be accepted by performance.",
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
    briefEndorsements: {
      carlill: "Advocate Grace Otieno (Lecturer)",
    },
    studyTopics: [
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
  });

  const app = createApp({
    config,
    logger: silentLogger(),
    checkDatabase: async () => undefined,
    repos,
  });

  return { app, repos, studentA, studentB };
}

describe("Phase 6 Legal AI Foundation & Solo Moot Court", () => {
  it("streams an answer over SSE and ends with the persisted final message", async () => {
    const { app, repos, studentA } = await build();
    const cookies = seedSession(repos, studentA);
    const res = await request(app)
      .post("/api/chat/ask/stream")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .buffer(true)
      .parse((r, cb) => {
        let data = "";
        r.setEncoding("utf8");
        r.on("data", (c) => (data += c));
        r.on("end", () => cb(null, data));
      })
      .send({
        unitId: "contract",
        mode: "explain_simply",
        question: "Explain unilateral offers in Carlill v Carbolic Smoke Ball Co",
      })
      .expect(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");
    expect(res.headers["x-accel-buffering"]).toBe("no");
    const events = [...String(res.body).matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].map((m) => ({
      type: m[1],
      data: JSON.parse(m[2]),
    }));
    expect(events.at(-1).type).toBe("final");
    expect(events.at(-1).data.data.assistantMessage.sources[0].id).toBe("carlill");
    expect(events.some((e) => e.type === "status")).toBe(true);
  });

  it("returns normal JSON errors from the stream route before streaming starts", async () => {
    const { app, repos, studentA } = await build();
    const cookies = seedSession(repos, studentA);
    await request(app)
      .post("/api/chat/ask/stream")
      .set("Cookie", cookies)
      .set(ORIGIN_HEADERS)
      .send({ unitId: "contract", mode: "explain_simply", question: "x", chatId: randomUUID() })
      .expect(404);
  });

  it("requires authentication on chat and moot routes", async () => {
    const { app } = await build();
    await request(app).get("/api/chats").expect(401);
    await request(app).get("/api/moot/sessions").expect(401);
  });

  it("grounds tutor answers in verified Kenyan sources, refuses fictional cases, and isolates user chats", async () => {
    const { app, repos, studentA, studentB } = await build();
    studentA.dailyCreditsRemaining = 25;
    const cookiesA = seedSession(repos, studentA);
    const cookiesB = seedSession(repos, studentB);

    const ask = await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({
        unitId: "contract",
        mode: "explain_simply",
        question: "Explain unilateral offers in Carlill v Carbolic Smoke Ball Co",
      })
      .expect(200);

    expect(ask.body.data.chatId).toBeTruthy();
    expect(ask.body.data.assistantMessage.verification.verificationStage).toBe("verified");
    expect(ask.body.data.assistantMessage.verification.reviewedBy).toBeUndefined();
    expect(ask.body.data.assistantMessage.sources[0].reviewedBy).toBe(
      "Advocate Grace Otieno (Lecturer)",
    );
    expect(ask.body.data.assistantMessage.sources[0].id).toBe("carlill");
    expect(ask.body.data.assistantMessage.contentMarkdown).toContain(
      "not a substitute for professional legal advice",
    );

    // Turning persisted assistant answer into flashcards works without client sourceIds
    // (Carlill is already in the synced deck but queued, so it is lifted into today's cards)
    const fc = await request(app)
      .post("/api/flashcards/from-answer")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ messageId: ask.body.data.assistantMessage.id })
      .expect(200);
    expect(fc.body.data.created).toBe(1);

    // Fictional authority is refused cleanly with zero fabricated citations
    const refused = await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({
        chatId: ask.body.data.chatId,
        unitId: "constitutional",
        mode: "explain_simply",
        question: "What did the Supreme Court rule in Republic v Imaginary Test Case 2099?",
      })
      .expect(200);
    expect(refused.body.data.assistantMessage.verification.verificationStage).toBe("not_found");
    expect(refused.body.data.assistantMessage.sources).toEqual([]);

    // Student B cannot read Student A's chat
    await request(app)
      .get(`/api/chats/${ask.body.data.chatId}`)
      .set("Cookie", cookiesB)
      .expect(404);

    // Conversational greetings return a friendly welcome without triggering not_found
    const hello = await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({
        unitId: "all",
        mode: "explain_simply",
        question: "Hello!",
      })
      .expect(200);
    expect(hello.body.data.assistantMessage.verification.verificationStage).toBe("verified");
    expect(hello.body.data.assistantMessage.contentMarkdown).toContain("Onus AI");
    expect(hello.body.data.assistantMessage.sources).toEqual([]);

    // Meta/conversational questions about Onus itself reply naturally without triggering not_found
    const meta = await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({
        unitId: "contract",
        mode: "explain_simply",
        question: "How accurate are you?",
      })
      .expect(200);
    expect(meta.body.data.assistantMessage.verification.verificationStage).toBe("verified");
    expect(meta.body.data.assistantMessage.contentMarkdown).toContain("Onus");
    expect(meta.body.data.assistantMessage.sources).toEqual([]);

    // Follow-up in a conversational thread stays conversational instead of matching random cases
    const metaFollowUp = await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({
        chatId: meta.body.data.chatId,
        unitId: "all",
        mode: "explain_simply",
        question: "What's his name?",
      })
      .expect(200);
    expect(metaFollowUp.body.data.assistantMessage.verification.verificationStage).toBe("verified");
    expect(metaFollowUp.body.data.assistantMessage.sources).toEqual([]);

    // Follow-up asking to simplify a legal answer MUST stay grounded (not hijacked by conversational mode)
    const simplifyFollowUp = await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({
        chatId: ask.body.data.chatId,
        unitId: "contract",
        mode: "explain_simply",
        question: "Can you simplify kindly",
      })
      .expect(200);
    expect(simplifyFollowUp.body.data.assistantMessage.sources.length).toBeGreaterThan(0);

    // Flagging marks the message and creates an open flag record
    const flagged = await request(app)
      .post(`/api/chats/${ask.body.data.assistantMessage.id}/flag`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({
        messageId: ask.body.data.assistantMessage.id,
        reason: "wrong_citation",
        notes: "Needs Kenyan Court of Appeal citation too",
      })
      .expect(201);
    expect(flagged.body.data.status).toBe("open");

    const chat = await request(app)
      .get(`/api/chats/${ask.body.data.chatId}`)
      .set("Cookie", cookiesA)
      .expect(200);
    expect(chat.body.data.messages[1].flagged).toBe(true);
    expect(repos.ai._evalRecords.length).toBe(3);
  });

  it("enforces student daily query limit from usage_settings", async () => {
    const { app, repos, studentA } = await build();
    studentA.dailyCreditsRemaining = 1;
    const cookiesA = seedSession(repos, studentA);

    await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ unitId: "contract", mode: "explain_simply", question: "Explain Carlill" })
      .expect(200);

    await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ unitId: "contract", mode: "explain_simply", question: "Explain Roscorla" })
      .expect(402);

    // Conversational meta questions also cannot bypass the daily limit
    await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ unitId: "all", mode: "explain_simply", question: "How accurate are you?" })
      .expect(402);
  });

  it("blocks concurrent parallel requests from racing past the daily quota", async () => {
    const { app, repos, studentA } = await build();
    studentA.dailyCreditsRemaining = 2;
    const cookiesA = seedSession(repos, studentA);

    const results = await Promise.all(
      [1, 2, 3, 4].map((n) =>
        request(app)
          .post("/api/chat/ask")
          .set("Cookie", cookiesA)
          .set(ORIGIN_HEADERS)
          .send({
            unitId: "contract",
            mode: "explain_simply",
            question: `Explain Carlill question ${n}`,
          }),
      ),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 200, 402, 402]);
  });

  it("supports external OpenAI-compatible and OpenRouter providers cleanly via abstraction", async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), headers: init?.headers });
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  "## Verified Summary\nCarlill [1893] 1 QB 256 establishes unilateral offer acceptance by performance. Educational legal study aid only — not a substitute for professional legal advice.",
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    try {
      const provider = createAiProvider({
        config: {
          ...config,
          aiProvider: "openrouter",
          aiApiKey: "test-key-never-logged",
          aiModel: "meta-llama/llama-3.3-70b-instruct:free",
          aiBaseUrl: "https://openrouter.ai/api/v1",
        },
        logger: silentLogger(),
      });
      const out = await provider.generateTutorAnswer({
        question: "Explain Carlill",
        unitId: "contract",
        mode: "explain_simply",
        language: "en",
        sources: [
          {
            id: "carlill",
            title: "Carlill",
            citation: "[1893] 1 QB 256",
            excerpt: "Unilateral offer",
            sourceUrl: "https://bailii.org",
          },
        ],
      });
      expect(out.verification.verificationStage).toBe("verified");
      expect(out.verification.note).toContain("meta-llama/llama-3.3-70b-instruct:free");
      expect(calls[0].url).toBe("https://openrouter.ai/api/v1/chat/completions");
      expect(calls[0].headers["HTTP-Referer"]).toBe(config.appOrigin);
      expect(calls[0].headers["X-Title"]).toBe("Onus AI");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("renders theory sources cleanly in grounded case_brief mode and sends full brief/ratio context to external providers", async () => {
    const grounded = createAiProvider({ config, logger: silentLogger() });
    const theoryOut = await grounded.generateTutorAnswer({
      question: "Explain Natural Law vs Positivism",
      unitId: "social-foundations",
      mode: "case_brief",
      language: "en",
      sources: [
        {
          id: "sfl-natural-positivism",
          title: "Natural Law vs Legal Positivism (Jurisprudence)",
          type: "theory",
          citation: "CoK 2010, Arts. 2 & 10; Jurisprudence",
          excerpt: "Natural law holds that valid law must conform to universal moral principles.",
          ratio:
            "Article 10 national values embed substantive moral standards into supreme positive law.",
          sourceUrl: "https://new.kenyalaw.org/akn/ke/act/2010/constitution/eng@2010-09-03",
        },
      ],
    });
    expect(theoryOut.contentMarkdown).toContain("## Jurisprudential Theory / Doctrine");
    expect(theoryOut.contentMarkdown).toContain("Natural law holds that valid law must conform");
    expect(theoryOut.contentMarkdown).toContain(
      "Article 10 national values embed substantive moral standards",
    );

    const originalFetch = globalThis.fetch;
    const bodies = [];
    globalThis.fetch = async (_url, init) => {
      bodies.push(JSON.parse(init?.body ?? "{}"));
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "Detailed explanation." } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    try {
      const provider = createAiProvider({
        config: {
          ...config,
          aiProvider: "openai",
          aiApiKey: "test-key-never-logged",
          aiModel: "gpt-4o-mini",
          aiBaseUrl: "https://api.openai.com/v1",
        },
        logger: silentLogger(),
      });
      await provider.generateTutorAnswer({
        question: "Explain Carlill",
        unitId: "contract",
        mode: "explain_simply",
        language: "en",
        sources: [
          {
            id: "carlill",
            title: "Carlill v Carbolic Smoke Ball Co",
            type: "case",
            citation: "[1893] 1 QB 256",
            principle: "General offers may be accepted by conduct.",
            excerpt: "Detailed Carlill facts and £1,000 bank deposit.",
            ratio: "Full ratio decidendi explaining serious contractual intent.",
            sourceUrl: "https://www.bailii.org/",
          },
        ],
        brief: {
          caseName: "Carlill v Carbolic Smoke Ball Co",
          citation: "[1893] 1 QB 256",
          court: "Court of Appeal (England)",
          year: 1893,
          facts: "Full brief facts including company and Mrs. Carlill arguments.",
          proceduralHistory: "Dismissed appeal.",
          issues: ["Can an advertisement be a unilateral offer?"],
          holding: "Mrs. Carlill succeeded.",
          ratioDecidendi: "Complete ratio with all principles.",
        },
      });
      const userPrompt = bodies[0]?.messages?.[1]?.content ?? "";
      expect(userPrompt).toContain("[Case] Carlill v Carbolic Smoke Ball Co");
      expect(userPrompt).toContain("Detailed Carlill facts and £1,000 bank deposit.");
      expect(userPrompt).toContain("Full ratio decidendi explaining serious contractual intent.");
      expect(userPrompt).toContain(
        "Full brief facts including company and Mrs. Carlill arguments.",
      );
      expect(bodies[0]?.messages?.[0]?.content ?? "").toContain("do not over-summarize");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("runs solo moot court rounds, tracks authorities, and produces scorecard", async () => {
    const { app, repos, studentA } = await build();
    studentA.dailyCreditsRemaining = 25;
    const cookiesA = seedSession(repos, studentA);

    const started = await request(app)
      .post("/api/moot/sessions")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ problemId: "unilateral-offer", side: "appellant" })
      .expect(201);
    const sessionId = started.body.data.id;
    expect(started.body.data.totalRounds).toBe(2);

    // Short submission rejected
    await request(app)
      .post(`/api/moot/sessions/${sessionId}/rounds`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({ sessionId, submission: "Too short" })
      .expect(400);

    await request(app)
      .post(`/api/moot/sessions/${sessionId}/rounds`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({
        sessionId,
        submission:
          "My Lord, it is submitted that under Carlill, the advertisement was a unilateral offer accepted by performance of its conditions.",
      })
      .expect(200);

    const done = await request(app)
      .post(`/api/moot/sessions/${sessionId}/rounds`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({
        sessionId,
        submission:
          "In conclusion, notice of acceptance was waived by the offeror's deposit showing serious intent, therefore the appeal should succeed.",
      })
      .expect(200);

    expect(done.body.data.status).toBe("complete");
    expect(done.body.data.scorecard.outOf).toBe(24);
    expect(done.body.data.authorities[0].used).toBe(true);

    await request(app)
      .delete(`/api/moot/sessions/${sessionId}`)
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .expect(204);
  });

  it("caches verified answers by normalized query and source set to skip repeat provider calls", async () => {
    const { app, repos, studentA, studentB } = await build();
    studentA.dailyCreditsRemaining = 25;
    const cookiesA = seedSession(repos, studentA);
    const cookiesB = seedSession(repos, studentB);

    const first = await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesA)
      .set(ORIGIN_HEADERS)
      .send({
        unitId: "contract",
        mode: "explain_simply",
        question: "Explain unilateral offers in Carlill v Carbolic Smoke Ball Co",
      })
      .expect(200);

    // Same question with different spacing/casing by another student hits the cache
    const second = await request(app)
      .post("/api/chat/ask")
      .set("Cookie", cookiesB)
      .set(ORIGIN_HEADERS)
      .send({
        unitId: "contract",
        mode: "explain_simply",
        question: "  explain   unilateral offers in carlill v carbolic smoke ball co ",
      })
      .expect(200);

    expect(second.body.data.assistantMessage.contentMarkdown).toBe(
      first.body.data.assistantMessage.contentMarkdown,
    );
    expect(repos.ai._answerCache?.size).toBe(1);
    const [cachedEntry] = [...repos.ai._answerCache.values()];
    expect(cachedEntry.hitCount).toBe(1);
  });
});
