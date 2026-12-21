import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAll } from "@/mocks/store";
import { resetMockState } from "@/mocks/legalData";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Frontend-backend live integration", () => {
  beforeEach(() => {
    clearAll();
    resetMockState();
    vi.resetModules();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends CSRF token on unsafe requests and omits body on GET", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost:4000");
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/csrf")) return jsonResponse({ csrfToken: "csrf-123" });
      return jsonResponse({ ok: true });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { liveJson } = await import("@/services/http");

    await liveJson("/api/library/materials?unitId=u1", "GET");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, getInit] = fetchMock.mock.calls[0]!;
    expect(getInit?.method).toBe("GET");
    expect(getInit?.body).toBeUndefined();
    expect(getInit?.credentials).toBe("include");

    await liveJson("/api/library/saved/m1", "PUT", { saved: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[1]![0])).toBe("http://localhost:4000/api/auth/csrf");
    const [, putInit] = fetchMock.mock.calls[2]!;
    expect(putInit?.method).toBe("PUT");
    expect((putInit?.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf-123");
    expect(putInit?.credentials).toBe("include");
  });

  it("tracks admin MFA pending state and mirrors live user into demo study context", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost:4000");
    vi.stubEnv("VITE_AUTH_API_MODE", "live");
    vi.stubEnv("VITE_USE_MOCK_API", "true");

    const adminDto = {
      id: "admin-1",
      email: "admin@onus.test",
      fullName: "Admin User",
      role: "ADMIN",
      studyLevel: "LLB_4",
      language: "EN",
      lowDataMode: false,
      subscriptionTier: "INSTITUTIONAL",
      emailVerified: true,
      mfaEnabled: true,
    };

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/csrf")) return jsonResponse({ csrfToken: "tok" });
      if (url.endsWith("/api/auth/login")) {
        return jsonResponse({ user: adminDto, mfa: { required: true, enrolled: true } });
      }
      if (url.endsWith("/api/auth/mfa/verify")) {
        return jsonResponse({ user: adminDto });
      }
      if (url.endsWith("/api/auth/logout")) {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { api } = await import("@/services/api");
    const { currentUser } = await import("@/mocks/legalData");
    await expect(api.demoLogin("student")).rejects.toThrow("Demo accounts are disabled.");
    await expect(api.switchDemoRole("admin")).rejects.toThrow("Demo role switching is disabled.");

    const pending = await api.login({ email: "admin@onus.test", password: "password1234" });
    expect(pending.role).toBe("admin");
    expect(pending.mfaPending).toBe(true);
    expect(pending.mfaEnrolled).toBe(true);
    expect(currentUser()?.id).toBe("admin-1");

    const verified = await api.verifyMfa("123456");
    expect(verified.mfaPending).toBe(false);

    await api.logout();
    expect(currentUser()).toBeNull();
  });

  it("routes live library materials, signed previews, saved items, and multipart uploads to Express", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "/");
    vi.stubEnv("VITE_AUTH_API_MODE", "live");
    vi.stubEnv("VITE_LIBRARY_API_MODE", "live");
    vi.stubEnv("VITE_USE_MOCK_API", "true");

    const sampleMaterial = {
      id: "mat-1",
      title: "Contract Notes",
      description: "Overview",
      programmeId: "p1",
      yearId: "y1",
      semesterId: "s1",
      unitId: "u1",
      category: "complete_unit_notes",
      access: "free",
      status: "published",
      file: { name: "notes.pdf", sizeBytes: 120, mimeType: "application/pdf" },
      uploadedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      downloads: 0,
    };

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: "csrf-live" });
      if (url.startsWith("/api/library/materials?")) return jsonResponse({ data: [sampleMaterial] });
      if (url === "/api/library/materials/mat-1/preview") {
        return jsonResponse({
          url: "/api/library/files/signed/abc",
          expiresAt: new Date().toISOString(),
          file: sampleMaterial.file,
        });
      }
      if (url === "/api/library/saved/mat-1") {
        return jsonResponse({ data: [{ materialId: "mat-1", savedAt: new Date().toISOString() }] });
      }
      if (url === "/api/library/entitlements") {
        return jsonResponse({ premiumUnlocked: false });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { libraryApi } = await import("@/services/library-api");

    const materials = await libraryApi.getMaterials({
      unitId: "u1",
      category: "complete_unit_notes",
    });
    expect(materials).toHaveLength(1);
    expect(String(fetchMock.mock.calls[0]![0])).toContain("/api/library/materials?");
    expect(String(fetchMock.mock.calls[0]![0])).toContain("unitId=u1");

    const preview = await libraryApi.getMaterialPreviewUrl("mat-1");
    expect(preview.url).toBe("/api/library/files/signed/abc");

    const saved = await libraryApi.saveMaterial("mat-1");
    expect(saved).toHaveLength(1);

    const entitlements = await libraryApi.getEntitlements();
    expect(entitlements.premiumUnlocked).toBe(false);
    await expect(libraryApi.setDemoPremiumUnlocked(true)).rejects.toThrow("enforced by the backend");
  });

  it("logs in automatically after live registration and notifies on 401 from protected endpoints", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "/");
    vi.stubEnv("VITE_AUTH_API_MODE", "live");
    vi.stubEnv("VITE_LIBRARY_API_MODE", "live");
    vi.stubEnv("VITE_USE_MOCK_API", "true");

    const userDto = {
      id: "u-new",
      email: "new@onus.test",
      fullName: "New Student",
      role: "STUDENT",
      studyLevel: "LLB_1",
      language: "EN",
      lowDataMode: false,
      subscriptionTier: "FREE",
      emailVerified: false,
      mfaEnabled: false,
    };

    const calls: string[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: "csrf-1" });
      if (url === "/api/auth/register") return jsonResponse({ user: userDto }, 201);
      if (url === "/api/auth/login") {
        return jsonResponse({ user: userDto, mfa: { required: false, enrolled: false } });
      }
      if (url === "/api/library/materials") {
        return jsonResponse({ message: "Please sign in to continue." }, 401);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { api } = await import("@/services/api");
    const { libraryApi } = await import("@/services/library-api");
    const { onUnauthorized } = await import("@/services/http");

    const signedUp = await api.register({
      fullName: "New Student",
      email: "new@onus.test",
      phoneNumber: "0712345678",
      password: "correct horse battery",
      studyLevel: "LLB_1",
    });
    expect(signedUp.id).toBe("u-new");
    expect(calls).toContain("/api/auth/register");
    expect(calls).toContain("/api/auth/login");

    const expired = vi.fn();
    const unsubscribe = onUnauthorized(expired);
    await expect(libraryApi.getMaterials()).rejects.toThrow("Please sign in to continue.");
    expect(expired).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("routes live admin console endpoints and adapts user/audit/treatment DTOs", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "/");
    vi.stubEnv("VITE_AUTH_API_MODE", "live");
    vi.stubEnv("VITE_ADMIN_API_MODE", "live");
    vi.stubEnv("VITE_USE_MOCK_API", "true");

    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: "csrf-admin" });
      if (url === "/api/admin/documents") {
        return jsonResponse({
          data: [
            {
              id: "carlill",
              title: "Carlill",
              type: "case",
              unitId: "contract",
              citation: "[1893] 1 QB 256",
              courtOrBody: "CA",
              year: 1893,
              licenceNote: "Public domain",
              chunkCount: 7,
              lastCheckedAt: "2026-12-10",
              status: "indexed",
              treatment: "good_law",
            },
          ],
        });
      }
      if (url === "/api/admin/documents/carlill" && init?.method === "PATCH") {
        const sent = JSON.parse(String(init.body));
        expect(sent.treatment).toBeNull();
        return jsonResponse({
          data: {
            id: "carlill",
            title: "Carlill",
            type: "case",
            unitId: "contract",
            citation: "[1893] 1 QB 256",
            courtOrBody: "CA",
            year: 1893,
            licenceNote: "Public domain",
            chunkCount: 7,
            lastCheckedAt: "2026-12-10",
            status: "indexed",
          },
        });
      }
      if (url === "/api/admin/users?pageSize=100") {
        return jsonResponse({
          data: [
            {
              id: "u-1",
              fullName: "Amani Mwangi",
              email: "amani@onus.test",
              role: "ADMIN",
              status: "ACTIVE",
              institutionId: "inst-1",
            },
          ],
        });
      }
      if (url === "/api/admin/institutions") {
        return jsonResponse({
          data: [
            {
              id: "inst-1",
              name: "University of Nairobi",
              plan: "pilot",
              status: "active",
              seatLimit: 300,
              students: 10,
              lecturers: 2,
              queries30d: 100,
              contact: "law@uonbi.ac.ke",
            },
          ],
        });
      }
      if (url === "/api/admin/users/u-1" && init?.method === "PATCH") {
        const sent = JSON.parse(String(init.body));
        expect(sent).toEqual({ role: "LECTURER", status: "SUSPENDED" });
        return jsonResponse({
          user: {
            id: "u-1",
            fullName: "Amani Mwangi",
            email: "amani@onus.test",
            role: "LECTURER",
            status: "SUSPENDED",
            institutionId: "inst-1",
          },
        });
      }
      if (url === "/api/admin/audit?pageSize=100") {
        return jsonResponse({
          data: [
            {
              id: "a1",
              actorLabel: "Amani Mwangi",
              action: "document.update",
              targetType: "corpus_document",
              targetId: "Carlill",
              detail: "Cleared treatment",
              createdAt: "2026-12-10T12:00:00.000Z",
            },
          ],
        });
      }
      if (url === "/api/admin/flags/assignees") {
        return jsonResponse({ data: [{ id: "u-2", name: "Grace Otieno", role: "lecturer" }] });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { api } = await import("@/services/api");

    const docs = await api.getDocuments();
    expect(docs).toHaveLength(1);

    const cleared = await api.updateDocument("carlill", { treatment: undefined });
    expect(cleared.treatment).toBeUndefined();

    const users = await api.getUsers();
    expect(users[0]?.institution).toBe("University of Nairobi");
    expect(users[0]?.role).toBe("admin");

    const updatedUser = await api.updateUser("u-1", { role: "lecturer", status: "suspended" });
    expect(updatedUser.role).toBe("lecturer");
    expect(updatedUser.status).toBe("suspended");

    const audit = await api.getAuditLog();
    expect(audit[0]?.target).toBe("Carlill");

    const assignees = await api.getFlagAssignees();
    expect(assignees[0]?.name).toBe("Grace Otieno");
  });

  it("routes live student study endpoints (briefs, saved notes, flashcards, practice, groups)", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "/");
    vi.stubEnv("VITE_AUTH_API_MODE", "live");
    vi.stubEnv("VITE_STUDY_API_MODE", "live");
    vi.stubEnv("VITE_USE_MOCK_API", "true");

    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: "csrf-study" });
      if (url === "/api/briefs") {
        return jsonResponse({ data: [{ id: "carlill", caseName: "Carlill", unitId: "contract" }] });
      }
      if (url === "/api/library/notes" && init?.method === "POST") {
        return jsonResponse(
          {
            data: {
              id: "n-1",
              targetId: "carlill",
              targetLabel: "Carlill v Carbolic Smoke Ball Co",
              body: "Offer to world",
              createdAt: "2026-12-10T14:00:00.000Z",
            },
          },
          201,
        );
      }
      if (url === "/api/quizzes/submit" && init?.method === "POST") {
        return jsonResponse({
          data: {
            questionId: "q1",
            correct: true,
            explanation: "Performance supplies acceptance.",
            expected: "Performing conditions",
          },
        });
      }
      if (url === "/api/flashcards") {
        return jsonResponse({
          data: [
            {
              id: "card-carlill",
              unitId: "contract",
              front: "Carlill",
              back: { ratio: "Unilateral offer", citation: "[1893] 1 QB 256" },
              dueAt: "2026-12-10T00:00:00.000Z",
              intervalDays: 0,
            },
          ],
        });
      }
      if (url === "/api/groups/join" && init?.method === "POST") {
        return jsonResponse({
          data: {
            id: "g-1",
            name: "KSL Squad",
            unitId: "civil-litigation",
            inviteCode: "ONUS-L3X9",
            members: [{ id: "me", name: "Wanjiku", role: "member" }],
            reading: [],
            sharedBriefIds: [],
            notes: [],
            messages: [],
            deck: [],
            moots: [],
          },
        });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { api } = await import("@/services/api");

    const briefs = await api.getBriefs();
    expect(briefs).toHaveLength(1);

    const note = await api.addNote("carlill", "Offer to world");
    expect(note.id).toBe("n-1");

    const quizRes = await api.submitQuiz({ questionId: "q1", optionId: "b" });
    expect(quizRes.correct).toBe(true);

    const cards = await api.getFlashcards();
    expect(cards[0]?.id).toBe("card-carlill");

    const joined = await api.joinGroup("ONUS-L3X9");
    expect(joined.inviteCode).toBe("ONUS-L3X9");
  });

  it("routes live lecturer portal endpoints (classes, assignments, marking, reviews, announcements)", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "/");
    vi.stubEnv("VITE_AUTH_API_MODE", "live");
    vi.stubEnv("VITE_LECTURER_API_MODE", "live");
    vi.stubEnv("VITE_USE_MOCK_API", "true");

    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: "csrf-lec" });
      if (url === "/api/lecturer/overview") {
        return jsonResponse({
          data: {
            classes: 2,
            students: 26,
            awaitingMarking: 3,
            openFlags: 2,
            needsAttention: [],
            recent: [],
          },
        });
      }
      if (url === "/api/lecturer/classes") {
        return jsonResponse({
          data: [
            {
              id: "c1",
              name: "LLB 3 Contract",
              unitId: "contract",
              institution: "UoN",
              joinCode: "CNTR-4821",
              archived: false,
              createdAt: "2026-12-10T00:00:00.000Z",
              students: [],
            },
          ],
        });
      }
      if (url === "/api/lecturer/submissions/sub-1/mark" && init?.method === "POST") {
        return jsonResponse({
          data: {
            id: "sub-1",
            classId: "c1",
            studentLabel: "Achieng Otieno",
            kind: "irac",
            prompt: "Past consideration",
            answer: "Issue...",
            aiMark: 14,
            maxMark: 20,
            aiComment: "Good",
            submittedAt: "2026-12-10T00:00:00.000Z",
            lecturerMark: 16,
            lecturerComment: "Well argued",
          },
        });
      }
      if (url === "/api/lecturer/brief-reviews/carlill" && init?.method === "POST") {
        return jsonResponse({
          data: { briefId: "carlill", status: "approved", history: [] },
        });
      }
      if (url === "/api/lecturer/submissions/export?classId=c1") {
        return jsonResponse({ data: "Student,Type\nAchieng Otieno,irac" });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { api } = await import("@/services/api");

    const ov = await api.getLecturerOverview();
    expect(ov.classes).toBe(2);

    const classes = await api.getClasses();
    expect(classes[0]?.joinCode).toBe("CNTR-4821");

    const marked = await api.markSubmission("sub-1", { mark: 16, comment: "Well argued" });
    expect(marked.lecturerMark).toBe(16);

    const reviewed = await api.reviewBrief("carlill", { status: "approved", note: "" });
    expect(reviewed.status).toBe("approved");

    const csv = await api.exportMarksCsv("c1");
    expect(csv).toContain("Achieng Otieno");
  });

  it("routes live AI tutor chat, answer flagging, and solo moot court endpoints", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "/");
    vi.stubEnv("VITE_AUTH_API_MODE", "live");
    vi.stubEnv("VITE_AI_API_MODE", "live");
    vi.stubEnv("VITE_USE_MOCK_API", "true");

    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: "csrf-ai" });
      if (url === "/api/chat/ask" && init?.method === "POST") {
        return jsonResponse({
          data: {
            chatId: "chat-1",
            userMessage: { id: "m-u", role: "user", contentMarkdown: "Explain Carlill", createdAt: "2026-12-10T15:00:00.000Z" },
            assistantMessage: {
              id: "m-a",
              role: "assistant",
              contentMarkdown: "## Verified Summary\nCarlill [1893] 1 QB 256",
              sources: [],
              verification: { verificationStage: "verified", verifiedCount: 1, unverifiedFilteredCount: 0, note: "Grounded" },
              createdAt: "2026-12-10T15:00:00.000Z",
            },
          },
        });
      }
      if (url === "/api/chats/m-a/flag" && init?.method === "POST") {
        return jsonResponse({ data: { id: "f-1", messageId: "m-a", status: "open" } }, 201);
      }
      if (url === "/api/moot/sessions" && init?.method === "POST") {
        return jsonResponse({
          data: {
            id: "ms-1",
            problemId: "carlill",
            title: "Carlill Moot",
            unitId: "contract",
            side: "appellant",
            issue: "Offer",
            totalRounds: 2,
            rounds: [],
            authorities: [],
            status: "active",
            createdAt: "2026-12-10T15:00:00.000Z",
          },
        }, 201);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { api } = await import("@/services/api");

    const res = await api.askTutor({ unitId: "contract", mode: "explain_simply", question: "Explain Carlill" });
    expect(res.chatId).toBe("chat-1");

    const flag = await api.flagAnswer({ messageId: "m-a", reason: "wrong_citation", notes: "Check" });
    expect(flag.status).toBe("open");

    const moot = await api.startMoot("carlill", "appellant");
    expect(moot.id).toBe("ms-1");
  });
});
