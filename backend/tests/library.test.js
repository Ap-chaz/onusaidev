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

/** Start the app with one admin and one student. */
async function build() {
  const passwordHash = await hashPassword(PASSWORD);
  const admin = userRow({ email: "admin@onus.test", role: "ADMIN", passwordHash });
  const student = userRow({ email: "student@onus.test", passwordHash });
  const lecturer = userRow({ email: "lecturer@onus.test", role: "LECTURER", passwordHash });
  const repos = createFakeRepos({ users: [admin, student, lecturer] });
  const app = createApp({
    config,
    logger: silentLogger(),
    checkDatabase: async () => undefined,
    repos,
  });
  return { app, repos, admin, student, lecturer };
}

/**
 * @param {ReturnType<typeof createFakeRepos>} repos
 * @param {any} user
 */
function seedSession(repos, user, { mfaVerified = true } = {}) {
  const raw = `library-session-${randomUUID()}`;
  repos._tables.sessions.push({
    id: randomUUID(),
    userId: user.id,
    tokenHash: sha256Hex(raw),
    ipAddress: "127.0.0.1",
    userAgent: "vitest",
    createdAt: new Date(),
    lastUsedAt: new Date(),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    revokedAt: null,
    mfaVerifiedAt: mfaVerified ? new Date() : null,
  });
  return raw;
}

/**
 * @param {import("express").Express} app
 * @param {string} sessionToken
 */
async function csrfFor(app, sessionToken) {
  const issued = await request(app)
    .get("/api/auth/csrf")
    .set("Cookie", `onus.sid=${sessionToken}`);
  return {
    token: issued.body.csrfToken,
    cookie: `onus.sid=${sessionToken}; onus.csrf=${issued.body.csrfToken}`,
  };
}

describe("academic hierarchy", () => {
  it("lets an admin create institution → programme → year → semester → unit", async () => {
    const { app, repos, admin, student } = await build();
    const adminSession = seedSession(repos, admin);
    const { token, cookie } = await csrfFor(app, adminSession);

    const post = (path, body) =>
      request(app).post(path).set("Cookie", cookie).set("X-CSRF-Token", token).send(body);

    const institution = await post("/api/admin/library/institutions", {
      name: "School of Law",
      slug: "school-of-law",
    });
    expect(institution.status).toBe(201);
    expect(institution.body.data.slug).toBe("school-of-law");

    const programme = await post("/api/admin/library/programmes", {
      institutionId: institution.body.data.id,
      name: "Bachelor of Laws",
      slug: "llb",
      awardLevel: "LLB",
    });
    expect(programme.status).toBe(201);

    const year = await post("/api/admin/library/years", {
      programmeId: programme.body.data.id,
      yearNumber: 1,
    });
    expect(year.status).toBe(201);
    expect(year.body.data.yearNumber).toBe(1);

    const semester = await post("/api/admin/library/semesters", {
      yearId: year.body.data.id,
      semesterNumber: 1,
    });
    expect(semester.status).toBe(201);

    const unit = await post("/api/admin/library/units", {
      semesterId: semester.body.data.id,
      code: "llb101",
      title: "Contract Law",
    });
    expect(unit.status).toBe(201);
    expect(unit.body.data.code).toBe("LLB101");

    // A student can walk the same tree.
    const studentSession = seedSession(repos, student);
    const studentCookie = `onus.sid=${studentSession}`;

    const institutions = await request(app)
      .get("/api/library/institutions")
      .set("Cookie", studentCookie);
    expect(institutions.status).toBe(200);
    expect(institutions.body.data).toHaveLength(1);

    const programmes = await request(app)
      .get(`/api/library/programmes?institutionId=${institution.body.data.id}`)
      .set("Cookie", studentCookie);
    expect(programmes.body.data[0].slug).toBe("llb");

    const years = await request(app)
      .get(`/api/library/years?programmeId=${programme.body.data.id}`)
      .set("Cookie", studentCookie);
    expect(years.body.data).toHaveLength(1);

    const semesters = await request(app)
      .get(`/api/library/semesters?yearId=${year.body.data.id}`)
      .set("Cookie", studentCookie);
    expect(semesters.body.data).toHaveLength(1);

    const units = await request(app)
      .get(`/api/library/units?semesterId=${semester.body.data.id}`)
      .set("Cookie", studentCookie);
    expect(units.body.data[0].code).toBe("LLB101");

    const detail = await request(app)
      .get(`/api/library/units/${unit.body.data.id}`)
      .set("Cookie", studentCookie);
    expect(detail.status).toBe(200);
    expect(detail.body.data.title).toBe("Contract Law");

    const actions = repos._tables.auditLogs.map((row) => row.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "library.institution_create",
        "library.programme_create",
        "library.year_create",
        "library.semester_create",
        "library.unit_create",
      ]),
    );
  });

  it("refuses a duplicate institution slug", async () => {
    const { app, repos, admin } = await build();
    const session = seedSession(repos, admin);
    const { token, cookie } = await csrfFor(app, session);
    const body = { name: "School of Law", slug: "school-of-law" };

    const first = await request(app)
      .post("/api/admin/library/institutions")
      .set("Cookie", cookie)
      .set("X-CSRF-Token", token)
      .send(body);
    expect(first.status).toBe(201);

    const second = await request(app)
      .post("/api/admin/library/institutions")
      .set("Cookie", cookie)
      .set("X-CSRF-Token", token)
      .send(body);
    expect(second.status).toBe(409);
    expect(second.body.code).toBe("CONFLICT");
  });

  it("returns 404 when the parent does not exist", async () => {
    const { app, repos, admin } = await build();
    const session = seedSession(repos, admin);
    const { token, cookie } = await csrfFor(app, session);

    const response = await request(app)
      .post("/api/admin/library/programmes")
      .set("Cookie", cookie)
      .set("X-CSRF-Token", token)
      .send({ institutionId: "missing-id", name: "LLB", slug: "llb" });

    expect(response.status).toBe(404);
  });

  it("requires a session to browse and an admin to write", async () => {
    const { app, repos, student, lecturer } = await build();

    expect((await request(app).get("/api/library/institutions")).status).toBe(401);

    for (const user of [student, lecturer]) {
      const session = seedSession(repos, user);
      const { token, cookie } = await csrfFor(app, session);

      const write = await request(app)
        .post("/api/admin/library/institutions")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", token)
        .send({ name: "School of Law", slug: "school-of-law" });
      expect(write.status).toBe(403);

      const read = await request(app)
        .get("/api/library/institutions")
        .set("Cookie", `onus.sid=${session}`);
      expect(read.status).toBe(200);
    }
  });

  it("rejects unknown fields and bad slugs", async () => {
    const { app, repos, admin } = await build();
    const session = seedSession(repos, admin);
    const { token, cookie } = await csrfFor(app, session);

    const extra = await request(app)
      .post("/api/admin/library/institutions")
      .set("Cookie", cookie)
      .set("X-CSRF-Token", token)
      .send({ name: "School of Law", slug: "school-of-law", role: "ADMIN" });
    expect(extra.status).toBe(400);
    expect(extra.body.code).toBe("VALIDATION_ERROR");

    const badSlug = await request(app)
      .post("/api/admin/library/institutions")
      .set("Cookie", cookie)
      .set("X-CSRF-Token", token)
      .send({ name: "School of Law", slug: "School Of Law!" });
    expect(badSlug.status).toBe(400);
  });
});
