import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { retrieveCourseNotes } from "../src/services/course-notes.service.js";
import { encryptSecret, sha256Hex } from "../src/utils/crypto.js";
import { hashPassword } from "../src/utils/password.js";
import { generateTotpSecret, totpCode } from "../src/utils/totp.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const PASSWORD = "correct horse battery staple";
const VALID_PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n", "latin1");
const EICAR_PDF = Buffer.from(
  "%PDF-1.4\nX5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*\n%%EOF\n",
  "latin1",
);
const FAKE_PDF = Buffer.from("<html><body>not really a pdf</body></html>", "utf8");

const tempDirs = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

async function makeTempConfig(overrides = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "onus-lib-test-"));
  tempDirs.push(root);
  return testConfig({
    corsOrigins: ["http://localhost:3000"],
    uploadTempDir: path.join(root, "uploads"),
    privateStorageDir: path.join(root, "private"),
    ...overrides,
  });
}

async function seedHierarchy(repos) {
  const inst = await repos.academic.createInstitution({
    name: "School of Law",
    slug: "school-of-law",
    country: "Kenya",
  });
  const prog = await repos.academic.createProgramme({
    institutionId: inst.id,
    name: "Bachelor of Laws",
    slug: "llb",
    awardLevel: "LLB",
  });
  const year = await repos.academic.createYear({ programmeId: prog.id, yearNumber: 1 });
  const sem = await repos.academic.createSemester({ yearId: year.id, semesterNumber: 1 });
  const unit = await repos.academic.createUnit({
    semesterId: sem.id,
    code: "LLB101",
    title: "Law of Contract",
    description: "Formation and remedies",
  });
  return { inst, prog, year, sem, unit };
}

async function seedUser(repos, config, role, overrides = {}) {
  const secret = role === "ADMIN" ? generateTotpSecret() : null;
  const user = await repos.users.create({
    id: randomUUID(),
    email: `${role.toLowerCase()}-${randomUUID().slice(0, 6)}@onus.test`,
    fullName: `${role} User`,
    passwordHash: await hashPassword(PASSWORD),
    role,
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    mfaEnabled: Boolean(secret),
    mfaSecret: secret ? encryptSecret(secret, config.sessionSecret) : null,
    ...overrides,
  });
  return { user, secret };
}

async function loginAgent(app, email, totpSecret = null) {
  const agent = request.agent(app);
  const csrf = await agent.get("/api/auth/csrf");
  await agent
    .post("/api/auth/login")
    .set("X-CSRF-Token", csrf.body.csrfToken)
    .send({ email, password: PASSWORD });

  if (totpSecret) {
    const csrf2 = await agent.get("/api/auth/csrf");
    await agent
      .post("/api/auth/mfa/verify")
      .set("X-CSRF-Token", csrf2.body.csrfToken)
      .send({ code: totpCode(totpSecret) });
  }
  const latestCsrf = await agent.get("/api/auth/csrf");
  return { agent, csrfToken: latestCsrf.body.csrfToken };
}

describe("Academic Library materials, uploads, security, and entitlements", () => {
  it("enforces auth and role boundaries for uploads and browsing", async () => {
    const config = await makeTempConfig();
    const repos = createFakeRepos();
    const { unit } = await seedHierarchy(repos);
    const { user: student } = await seedUser(repos, config, "STUDENT");
    const { user: lecturer } = await seedUser(repos, config, "LECTURER");

    const app = createApp({
      config,
      logger: silentLogger(),
      checkDatabase: async () => undefined,
      repos,
    });

    // Unauthenticated requests are rejected.
    expect((await request(app).get("/api/library/materials")).status).toBe(401);
    expect((await request(app).get("/api/library/saved")).status).toBe(401);
    expect((await request(app).get("/api/library/entitlements")).status).toBe(401);

    // Student cannot upload.
    const studentLogin = await loginAgent(app, student.email);
    const studentUpload = await studentLogin.agent
      .post("/api/admin/library/materials")
      .set("X-CSRF-Token", studentLogin.csrfToken)
      .field("title", "Student Upload")
      .field("description", "Not allowed")
      .field("unitId", unit.id)
      .field("category", "complete_unit_notes")
      .attach("file", VALID_PDF, { filename: "notes.pdf", contentType: "application/pdf" });
    expect(studentUpload.status).toBe(403);

    // Lecturer cannot upload.
    const lecturerLogin = await loginAgent(app, lecturer.email);
    const lecturerUpload = await lecturerLogin.agent
      .post("/api/admin/library/materials")
      .set("X-CSRF-Token", lecturerLogin.csrfToken)
      .field("title", "Lecturer Upload")
      .field("description", "Not allowed")
      .field("unitId", unit.id)
      .field("category", "complete_unit_notes")
      .attach("file", VALID_PDF, { filename: "notes.pdf", contentType: "application/pdf" });
    expect(lecturerUpload.status).toBe(403);
  });

  it("lets an admin upload, publish, replace PDF, unpublish, archive, and soft-delete while hiding drafts from students", async () => {
    const config = await makeTempConfig();
    const repos = createFakeRepos();
    const { unit } = await seedHierarchy(repos);
    const { user: admin, secret } = await seedUser(repos, config, "ADMIN");
    const { user: student } = await seedUser(repos, config, "STUDENT");

    const app = createApp({
      config,
      logger: silentLogger(),
      checkDatabase: async () => undefined,
      repos,
    });

    const adminLogin = await loginAgent(app, admin.email, secret);
    const studentLogin = await loginAgent(app, student.email);

    // Upload as draft.
    const uploadRes = await adminLogin.agent
      .post("/api/admin/library/materials")
      .set("X-CSRF-Token", adminLogin.csrfToken)
      .field("title", "Lecture 01 — Consideration")
      .field("description", "Core doctrines of consideration in Kenyan contract law.")
      .field("unitId", unit.id)
      .field("category", "daily_lecture_notes")
      .field("access", "free")
      .field("status", "draft")
      .attach("file", VALID_PDF, { filename: "lecture-01.pdf", contentType: "application/pdf" });

    expect(uploadRes.status).toBe(201);
    const materialId = uploadRes.body.data.id;
    expect(uploadRes.body.data.status).toBe("draft");
    expect(uploadRes.body.data.unitId).toBe(unit.id);
    // Temp staging directory must be cleaned up.
    expect(await readdir(config.uploadTempDir)).toEqual([]);

    // Student cannot see draft material in list, detail, or preview.
    const listDrafts = await studentLogin.agent.get("/api/library/materials");
    expect(listDrafts.status).toBe(200);
    expect(listDrafts.body.data).toHaveLength(0);
    expect((await studentLogin.agent.get(`/api/library/materials/${materialId}`)).status).toBe(404);
    expect(
      (await studentLogin.agent.get(`/api/library/materials/${materialId}/preview`)).status,
    ).toBe(404);

    // Publish and verify student can browse, save, preview, and download.
    const pubRes = await adminLogin.agent
      .post(`/api/admin/library/materials/${materialId}/publish`)
      .set("X-CSRF-Token", adminLogin.csrfToken);
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.status).toBe("published");

    const studentList = await studentLogin.agent.get("/api/library/materials");
    expect(studentList.body.data).toHaveLength(1);

    const saveRes = await studentLogin.agent
      .put(`/api/library/saved/${materialId}`)
      .set("X-CSRF-Token", studentLogin.csrfToken);
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.data).toHaveLength(1);

    const previewGrant = await studentLogin.agent.get(`/api/library/materials/${materialId}/preview`);
    expect(previewGrant.status).toBe(200);
    expect(previewGrant.body.url).toContain("/api/library/files/signed/");

    const pdfStream = await studentLogin.agent.get(previewGrant.body.url);
    expect(pdfStream.status).toBe(200);
    expect(pdfStream.headers["content-type"]).toContain("application/pdf");
    expect(pdfStream.headers["x-content-type-options"]).toBe("nosniff");

    const downloadGrant = await studentLogin.agent.get(
      `/api/library/materials/${materialId}/download`,
    );
    expect(downloadGrant.status).toBe(200);

    const updatedMat = await studentLogin.agent.get(`/api/library/materials/${materialId}`);
    expect(updatedMat.body.data.downloads).toBe(1);

    // Replace PDF -> increments versionNumber to 2.
    const replaceRes = await adminLogin.agent
      .put(`/api/admin/library/materials/${materialId}/file`)
      .set("X-CSRF-Token", adminLogin.csrfToken)
      .attach("file", VALID_PDF, { filename: "lecture-01-v2.pdf", contentType: "application/pdf" });
    expect(replaceRes.status).toBe(200);
    expect(replaceRes.body.data.versionNumber).toBe(2);
    expect(replaceRes.body.data.file.name).toBe("lecture-01-v2.pdf");

    // Unpublish -> hidden from students again.
    const unpubRes = await adminLogin.agent
      .post(`/api/admin/library/materials/${materialId}/unpublish`)
      .set("X-CSRF-Token", adminLogin.csrfToken);
    expect(unpubRes.status).toBe(200);
    expect(unpubRes.body.data.status).toBe("unpublished");
    expect((await studentLogin.agent.get("/api/library/materials")).body.data).toHaveLength(0);

    // Archive and soft-delete.
    const archRes = await adminLogin.agent
      .post(`/api/admin/library/materials/${materialId}/archive`)
      .set("X-CSRF-Token", adminLogin.csrfToken);
    expect(archRes.body.data.status).toBe("archived");

    const delRes = await adminLogin.agent
      .delete(`/api/admin/library/materials/${materialId}`)
      .set("X-CSRF-Token", adminLogin.csrfToken);
    expect(delRes.status).toBe(204);
    expect((await adminLogin.agent.get("/api/admin/library/materials")).body.data).toHaveLength(0);
  });

  it("rejects invalid PDFs and quarantines malware-infected files", async () => {
    const config = await makeTempConfig({ maxPdfBytes: 2048 });
    const repos = createFakeRepos();
    const { unit } = await seedHierarchy(repos);
    const { user: admin, secret } = await seedUser(repos, config, "ADMIN");

    const app = createApp({
      config,
      logger: silentLogger(),
      checkDatabase: async () => undefined,
      repos,
    });
    const adminLogin = await loginAgent(app, admin.email, secret);

    // Wrong extension.
    const wrongExt = await adminLogin.agent
      .post("/api/admin/library/materials")
      .set("X-CSRF-Token", adminLogin.csrfToken)
      .field("title", "Not a PDF")
      .field("description", "Rejected extension")
      .field("unitId", unit.id)
      .field("category", "other")
      .attach("file", VALID_PDF, { filename: "notes.txt", contentType: "text/plain" });
    expect(wrongExt.status).toBe(400);

    // Disguised HTML with .pdf extension fails structural/signature check.
    const fakePdf = await adminLogin.agent
      .post("/api/admin/library/materials")
      .set("X-CSRF-Token", adminLogin.csrfToken)
      .field("title", "Fake PDF")
      .field("description", "HTML disguised as PDF")
      .field("unitId", unit.id)
      .field("category", "other")
      .attach("file", FAKE_PDF, { filename: "evil.pdf", contentType: "application/pdf" });
    expect(fakePdf.status).toBe(503);

    // Oversized file rejected cleanly.
    const huge = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(3000, "a"), Buffer.from("\n%%EOF")]);
    const bigRes = await adminLogin.agent
      .post("/api/admin/library/materials")
      .set("X-CSRF-Token", adminLogin.csrfToken)
      .field("title", "Too Big")
      .field("description", "Exceeds limit")
      .field("unitId", unit.id)
      .field("category", "other")
      .attach("file", huge, { filename: "huge.pdf", contentType: "application/pdf" });
    expect(bigRes.status).toBe(400);

    // EICAR malware payload is quarantined and audited.
    const infectedRes = await adminLogin.agent
      .post("/api/admin/library/materials")
      .set("X-CSRF-Token", adminLogin.csrfToken)
      .field("title", "Infected PDF")
      .field("description", "Contains EICAR")
      .field("unitId", unit.id)
      .field("category", "other")
      .attach("file", EICAR_PDF, { filename: "eicar.pdf", contentType: "application/pdf" });
    expect(infectedRes.status).toBe(422);
    expect(infectedRes.body.code).toBe("FILE_QUARANTINED");
    expect(repos._tables.fileObjects.some((f) => f.quarantined && f.scanStatus === "INFECTED")).toBe(
      true,
    );
    expect(
      repos._tables.auditLogs.some((log) => log.action === "library.upload_quarantined"),
    ).toBe(true);
    expect(await readdir(config.uploadTempDir)).toEqual([]);
  });

  it("enforces premium entitlements and blocks access after revocation", async () => {
    const config = await makeTempConfig();
    const repos = createFakeRepos();
    const { unit } = await seedHierarchy(repos);
    const { user: admin, secret } = await seedUser(repos, config, "ADMIN");
    const { user: student } = await seedUser(repos, config, "STUDENT");

    const app = createApp({
      config,
      logger: silentLogger(),
      checkDatabase: async () => undefined,
      repos,
    });
    const adminLogin = await loginAgent(app, admin.email, secret);
    const studentLogin = await loginAgent(app, student.email);

    const uploadRes = await adminLogin.agent
      .post("/api/admin/library/materials")
      .set("X-CSRF-Token", adminLogin.csrfToken)
      .field("title", "Premium Revision Pack")
      .field("description", "Exam preparation guide.")
      .field("unitId", unit.id)
      .field("category", "revision_materials")
      .field("access", "premium")
      .field("status", "published")
      .attach("file", VALID_PDF, { filename: "revision.pdf", contentType: "application/pdf" });
    expect(uploadRes.status).toBe(201);
    const materialId = uploadRes.body.data.id;

    // Without entitlement -> 403.
    const denied = await studentLogin.agent.get(`/api/library/materials/${materialId}/download`);
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe("ENTITLEMENT_REQUIRED");
    expect((await studentLogin.agent.get("/api/library/entitlements")).body.premiumUnlocked).toBe(
      false,
    );

    // Grant entitlement -> 200.
    const grantRes = await adminLogin.agent
      .post("/api/admin/library/entitlements")
      .set("X-CSRF-Token", adminLogin.csrfToken)
      .send({ userId: student.id, scope: "ALL_PREMIUM", note: "Semester Scholar" });
    expect(grantRes.status).toBe(201);
    const entitlementId = grantRes.body.data.id;

    expect((await studentLogin.agent.get("/api/library/entitlements")).body.premiumUnlocked).toBe(
      true,
    );
    const allowed = await studentLogin.agent.get(`/api/library/materials/${materialId}/download`);
    expect(allowed.status).toBe(200);

    // Revoke entitlement -> 403 again.
    const revokeRes = await adminLogin.agent
      .post(`/api/admin/library/entitlements/${entitlementId}/revoke`)
      .set("X-CSRF-Token", adminLogin.csrfToken);
    expect(revokeRes.status).toBe(200);

    expect((await studentLogin.agent.get("/api/library/entitlements")).body.premiumUnlocked).toBe(
      false,
    );
    const afterRevoke = await studentLogin.agent.get(`/api/library/materials/${materialId}/preview`);
    expect(afterRevoke.status).toBe(403);
    expect(afterRevoke.body.code).toBe("ENTITLEMENT_REQUIRED");
  });

  it("holds student uploads in pending review, blocks other students, indexes on approval, and removes chunks on rejection", async () => {
    const config = await makeTempConfig();
    const repos = createFakeRepos();
    const { unit } = await seedHierarchy(repos);
    const { user: uploader } = await seedUser(repos, config, "STUDENT");
    const { user: otherStudent } = await seedUser(repos, config, "STUDENT");
    const { user: admin, secret: adminSecret } = await seedUser(repos, config, "ADMIN");

    const app = createApp({
      config,
      logger: silentLogger(),
      checkDatabase: async () => undefined,
      repos,
    });

    const stream =
      "BT /F1 12 Tf 72 720 Td (Offer acceptance consideration promissory estoppel in Kenyan contract law) Tj ET";
    const textPdf = Buffer.from(
      `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n%%EOF\n`,
      "latin1",
    );

    const uploaderLogin = await loginAgent(app, uploader.email);
    const otherLogin = await loginAgent(app, otherStudent.email);
    const adminLogin = await loginAgent(app, admin.email, adminSecret);

    // 1. Student uploads a PDF -> saved as pending review (not published, not indexed).
    const uploadRes = await uploaderLogin.agent
      .post("/api/library/materials")
      .set("X-CSRF-Token", uploaderLogin.csrfToken)
      .field("title", "Contract Lecture 1 Student Notes")
      .field("description", "Offer, acceptance, and consideration.")
      .field("unitId", unit.id)
      .field("category", "daily_lecture_notes")
      .attach("file", textPdf, { filename: "contract-notes.pdf", contentType: "application/pdf" });
    expect(uploadRes.status).toBe(201);
    const materialId = uploadRes.body.data.id;
    expect(uploadRes.body.data.status).toBe("draft");
    expect(uploadRes.body.data.reviewStatus).toBe("pending");
    expect(uploadRes.body.data.uploaderRole).toBe("student");
    expect(await repos.lecturer.listDocumentChunks(materialId)).toHaveLength(0);

    // Pending upload does not appear in public library search or tutor course-notes retrieval.
    const searchPending = await otherLogin.agent.get("/api/library/materials?q=Contract");
    expect(searchPending.status).toBe(200);
    expect(searchPending.body.data).toHaveLength(0);

    const retrievedPending = await retrieveCourseNotes({
      lecturerRepo: repos.lecturer,
      studyUnit: { code: "LLB101", name: "Law of Contract" },
      question: "Explain offer acceptance consideration promissory estoppel",
    });
    expect(retrievedPending).toHaveLength(0);

    // 2. Uploader and admin can view/preview/download; another student cannot (including signed URL).
    expect((await uploaderLogin.agent.get(`/api/library/materials/${materialId}`)).status).toBe(200);
    expect((await adminLogin.agent.get(`/api/library/materials/${materialId}`)).status).toBe(200);
    expect((await otherLogin.agent.get(`/api/library/materials/${materialId}`)).status).toBe(404);

    const uploaderDownload = await uploaderLogin.agent.get(
      `/api/library/materials/${materialId}/download`,
    );
    expect(uploaderDownload.status).toBe(200);
    const signedPath = uploaderDownload.body.url;

    const otherDownload = await otherLogin.agent.get(
      `/api/library/materials/${materialId}/download`,
    );
    expect(otherDownload.status).toBe(404);

    const otherSigned = await otherLogin.agent.get(signedPath);
    expect(otherSigned.status).toBe(404);

    const uploaderSigned = await uploaderLogin.agent.get(signedPath);
    expect(uploaderSigned.status).toBe(200);

    // 3. Non-admin cannot approve.
    const nonAdminApprove = await otherLogin.agent
      .post(`/api/admin/library/materials/${materialId}/approve`)
      .set("X-CSRF-Token", otherLogin.csrfToken);
    expect(nonAdminApprove.status).toBe(403);

    // 4. Admin approval publishes, indexes, and makes it searchable + labeled as student notes.
    const approveRes = await adminLogin.agent
      .post(`/api/admin/library/materials/${materialId}/approve`)
      .set("X-CSRF-Token", adminLogin.csrfToken);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("published");
    expect(approveRes.body.data.reviewStatus).toBe("approved");

    const searchApproved = await otherLogin.agent.get("/api/library/materials?q=Contract");
    expect(searchApproved.status).toBe(200);
    expect(searchApproved.body.data).toHaveLength(1);

    const chunksAfterApprove = await repos.lecturer.listDocumentChunks(materialId);
    expect(chunksAfterApprove.length).toBeGreaterThan(0);
    expect(chunksAfterApprove[0].status).toBe("verbatim");

    // Retrying indexing does not create duplicate chunks.
    const retryRes = await adminLogin.agent
      .post(`/api/admin/library/materials/${materialId}/retry-index`)
      .set("X-CSRF-Token", adminLogin.csrfToken);
    expect(retryRes.status).toBe(200);
    expect(await repos.lecturer.listDocumentChunks(materialId)).toHaveLength(
      chunksAfterApprove.length,
    );

    const retrievedApproved = await retrieveCourseNotes({
      lecturerRepo: repos.lecturer,
      studyUnit: { code: "LLB101", name: "Law of Contract" },
      question: "Explain offer acceptance consideration promissory estoppel",
    });
    expect(retrievedApproved.length).toBeGreaterThan(0);
    expect(retrievedApproved[0].isStudentNote).toBe(true);
    expect(retrievedApproved[0].uploaderRole).toBe("student");

    // 5. Rejection removes chunks, hides from search/retrieval, and exposes reason in My uploads.
    const rejectRes = await adminLogin.agent
      .post(`/api/admin/library/materials/${materialId}/reject`)
      .set("X-CSRF-Token", adminLogin.csrfToken)
      .send({ reason: "Unverified case citations in notes" });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.reviewStatus).toBe("rejected");
    expect(rejectRes.body.data.status).toBe("unpublished");
    expect(await repos.lecturer.listDocumentChunks(materialId)).toHaveLength(0);

    const myUploads = await uploaderLogin.agent.get("/api/library/my-uploads");
    expect(myUploads.status).toBe(200);
    expect(myUploads.body.data[0].reviewStatus).toBe("rejected");
    expect(myUploads.body.data[0].rejectionReason).toBe("Unverified case citations in notes");

    const retrievedAfterReject = await retrieveCourseNotes({
      lecturerRepo: repos.lecturer,
      studyUnit: { code: "LLB101", name: "Law of Contract" },
      question: "Explain offer acceptance consideration promissory estoppel",
    });
    expect(retrievedAfterReject).toHaveLength(0);
  });
});
