import { API_BASE_URL, API_CONFIGURED, liveFetch, liveJson, readApiError } from "@/services/http";
import {
  cacheBriefs,
  cacheSavedLibrary,
  cacheUnits,
  getOfflineBrief,
  getOfflineBriefs,
  getOfflineSavedLibrary,
  getOfflineUnits,
  removeOfflineUnitPack,
  saveOfflineUnitPack,
} from "@/lib/offline-store";
import type {
  AskTutorRequest,
  AskTutorStreamHandlers,
  AskTutorResponse,
  AdminPaymentsOverview,
  BillingPlan,
  CaseBrief,
  ChatSession,
  CorpusDocument,
  CorpusSuggestionItem,
  DocumentMetadataRequest,
  FlagAnswerRequest,
  FlaggedItem,
  LegalUnit,
  LoginRequest,
  RegisterRequest,
  ReviewedAnswerCounts,
  ReviewedAnswerItem,
  ReviewFlagRequest,
  StudyLevel,
  UserProfile,
  UserRole,
  AdminUser,
  CitationGraphData,
  CreateAssignmentRequest,
  CreateFlashcardRequest,
  EvalRun,
  FlashcardItem,
  FlashcardRating,
  GroupAssignment,
  IracAttempt,
  IracReviewRequest,
  IracReviewResponse,
  LecturerAnalytics,
  Announcement,
  BriefReview,
  ClassInsights,
  CreateAnnouncementRequest,
  CreateClassRequest,
  LecturerAssignment,
  LecturerClass,
  LecturerExam,
  LecturerMaterial,
  LecturerOverview,
  LecturerSettings,
  MarkSubmissionRequest,
  MarkingSubmission,
  ReviewBriefRequest,
  SaveExamRequest,
  SaveLecturerAssignmentRequest,
  GroupMootSeat,
  EvalHistoryPoint,
  AuditEntry,
  Institution,
  InviteUserRequest,
  UsageSettings,
  UpdateDocumentRequest,
  MootProblem,
  MootSession,
  MootSide,
  MootSubmitRequest,
  MpesaCheckoutRequest,
  MpesaPaymentStatus,
  OfflinePack,
  PastPaperQuestion,
  QuizQuestion,
  QuizSubmissionRequest,
  QuizSubmissionResult,
  RevisionProgressSummary,
  SavedLibrary,
  SavedNote,
  StudyDataExport,
  StudyGroup,
  SubscriptionStatus,
  SyncLogEntry,
  UpdateProfileRequest,
  UsageCostMetrics,
  ConnectAdminReport,
  ConnectBlock,
  ConnectChallenge,
  ConnectChallengeEntry,
  ConnectLeaderboardEntry,
  ConnectMatchmakingStatus,
  ConnectPeerReviewItem,
  ConnectPost,
  ConnectProfile,
  ConnectPublicProfile,
  ConnectReaction,
  ConnectRoom,
  ConnectRoomType,
  CreateConnectPostRequest,
  CreateConnectReportRequest,
  UpdateConnectProfileRequest,
} from "@/types/api";
export const USE_MOCK_API =
  !import.meta.env.PROD && import.meta.env["VITE_USE_MOCK_API"] === "true";
/** Auth alone can call the Express service while the rest of the app stays on demo data. */
export const AUTH_API_LIVE =
  import.meta.env.PROD || import.meta.env["VITE_AUTH_API_MODE"] === "live" || !USE_MOCK_API;
/** Admin Console & Staff Flag Queue can call Express while study modules stay on demo data. */
export const ADMIN_API_LIVE = import.meta.env["VITE_ADMIN_API_MODE"] === "live" || !USE_MOCK_API;
/** Student Study Modules (briefs, saved shelf, flashcards, practice, groups) call Express. */
export const STUDY_API_LIVE = import.meta.env["VITE_STUDY_API_MODE"] === "live" || !USE_MOCK_API;
/** Lecturer Portal (classes, assignments, exams, marking, insights, reviews) calls Express. */
export const LECTURER_API_LIVE =
  import.meta.env["VITE_LECTURER_API_MODE"] === "live" || !USE_MOCK_API;
/** Legal AI Tutor Chats, Flagging & Solo Moot Court call Express. */
export const AI_API_LIVE = import.meta.env["VITE_AI_API_MODE"] === "live" || !USE_MOCK_API;
/** Onus Connect (verified student community, rooms, leaderboards, matchmaking) calls Express. */
export const CONNECT_API_LIVE = import.meta.env["VITE_CONNECT_API_MODE"] === "live" || !USE_MOCK_API;

interface BackendUserDto {
  id: string;
  email: string;
  fullName: string;
  role: string;
  studyLevel?: StudyLevel | null;
  language?: string | null;
  lowDataMode?: boolean;
  subscriptionTier?: string | null;
  planTier?: string | null;
  planExpiresAt?: string | null;
  dailyCreditsRemaining?: number;
  dailyCreditsLimit?: number | null;
  bonusCredits?: number;
  creditsResetAt?: string | null;
  freeCreditsEligible?: boolean;
  phoneNumber?: string | null;
  institution?: string | null;
  studyYear?: string | null;
  isVerifiedStudent?: boolean;
  studentIdProofUrl?: string | null;
  emailVerified?: boolean;
  mfaEnabled?: boolean;
}

interface BackendMeResponse {
  user: BackendUserDto;
  session?: { mfaPending?: boolean };
}

interface BackendLoginResponse {
  user: BackendUserDto;
  mfa?: { required?: boolean; enrolled?: boolean };
}

interface BackendMfaSetupResponse {
  secret: string;
  otpauthUrl: string;
}

interface BackendMfaEnableResponse {
  recoveryCodes: string[];
}

interface BackendProfilePatch {
  fullName?: string;
  studyLevel?: StudyLevel;
  language?: string;
  lowDataMode?: boolean;
}

interface BackendExportResponse {
  exportedAt: string;
  user: BackendUserDto;
  sessions: unknown[];
  auditLogs: unknown[];
}

type MockModules = {
  mockApi: typeof import("@/mocks/legalData").mockApi;
  syncLiveSessionUser: typeof import("@/mocks/legalData").syncLiveSessionUser;
  study: typeof import("@/mocks/studyData");
  lec: typeof import("@/mocks/lecturerData");
  connect: typeof import("@/mocks/connectData").mockConnect;
};

async function loadMocks(): Promise<MockModules> {
  if (import.meta.env.PROD) {
    throw new Error("Mock API is disabled in production.");
  }
  const [{ mockApi, syncLiveSessionUser }, study, lec, { mockConnect }] = await Promise.all([
    import("@/mocks/legalData"),
    import("@/mocks/studyData"),
    import("@/mocks/lecturerData"),
    import("@/mocks/connectData"),
  ]);
  return { mockApi, syncLiveSessionUser, study, lec, connect: mockConnect };
}

async function run<T>(
  mock: (mocks: MockModules) => T | Promise<T>,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  if (!USE_MOCK_API) return liveJson<T>(path, method, body);
  const mocks = await loadMocks();
  await new Promise((resolve) => setTimeout(resolve, 300 + Math.random() * 400));
  return mock(mocks);
}

/** Backend user DTO → the profile shape the screens already use. */
function toUserProfile(
  user: BackendUserDto,
  sessionFlags?: { mfaPending?: boolean; mfaEnrolled?: boolean },
): UserProfile {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role.toLowerCase() as UserRole,
    studyLevel: user.studyLevel ?? "LLB_1",
    language: (user.language ?? "EN").toLowerCase() === "sw" ? "sw" : "en",
    lowDataMode: Boolean(user.lowDataMode),
    subscriptionTier: (
      user.planTier ?? user.subscriptionTier ?? "FREE"
    ).toLowerCase() as UserProfile["subscriptionTier"],
    ...(user.planTier ? { planTier: user.planTier.toLowerCase() as UserProfile["subscriptionTier"] } : {}),
    ...(user.planExpiresAt !== undefined ? { planExpiresAt: user.planExpiresAt } : {}),
    ...(user.dailyCreditsRemaining !== undefined
      ? { dailyCreditsRemaining: user.dailyCreditsRemaining }
      : {}),
    ...(user.dailyCreditsLimit !== undefined ? { dailyCreditsLimit: user.dailyCreditsLimit } : {}),
    ...(user.bonusCredits !== undefined ? { bonusCredits: user.bonusCredits } : {}),
    ...(user.creditsResetAt !== undefined ? { creditsResetAt: user.creditsResetAt } : {}),
    ...(user.freeCreditsEligible !== undefined
      ? { freeCreditsEligible: user.freeCreditsEligible }
      : {}),
    ...(user.phoneNumber !== undefined ? { phoneNumber: user.phoneNumber } : {}),
    ...(user.institution !== undefined && user.institution ? { institution: user.institution } : {}),
    ...(user.studyYear !== undefined ? { studyYear: user.studyYear } : {}),
    ...(user.isVerifiedStudent !== undefined ? { isVerifiedStudent: user.isVerifiedStudent } : {}),
    ...(user.studentIdProofUrl !== undefined ? { studentIdProofUrl: user.studentIdProofUrl } : {}),
    emailVerified: Boolean(user.emailVerified),
    mfaEnabled: Boolean(user.mfaEnabled),
    ...(sessionFlags?.mfaPending !== undefined ? { mfaPending: sessionFlags.mfaPending } : {}),
    ...(sessionFlags?.mfaEnrolled !== undefined
      ? { mfaEnrolled: sessionFlags.mfaEnrolled }
      : { mfaEnrolled: Boolean(user.mfaEnabled) }),
  };
}

async function withSyncedUser(profile: UserProfile): Promise<UserProfile> {
  if (AUTH_API_LIVE && USE_MOCK_API) {
    const { syncLiveSessionUser } = await loadMocks();
    syncLiveSessionUser(profile);
  }
  return profile;
}

export const api = {
  me: async (): Promise<UserProfile | null> => {
    if (!AUTH_API_LIVE)
      return run<UserProfile | null>(({ mockApi }) => mockApi.me(), "/api/auth/me");
    if (!API_CONFIGURED) return null;
    const response = await fetch(`${API_BASE_URL}/api/auth/me`, { credentials: "include" });
    if (response.status === 401) {
      if (USE_MOCK_API) {
        const { syncLiveSessionUser } = await loadMocks();
        syncLiveSessionUser(null);
      }
      return null;
    }
    if (!response.ok) throw await readApiError(response);
    const payload = (await response.json()) as BackendMeResponse;
    return withSyncedUser(
      toUserProfile(payload.user, {
        mfaPending: Boolean(payload.session?.mfaPending),
        mfaEnrolled: Boolean(payload.user.mfaEnabled),
      }),
    );
  },
  register: async (data: RegisterRequest): Promise<UserProfile> => {
    if (!AUTH_API_LIVE)
      return run<UserProfile>(
        ({ mockApi }) => mockApi.register(data),
        "/api/auth/register",
        "POST",
        data,
      );
    // The Express service validates strictly: send only the fields it accepts.
    await liveJson<{ user: BackendUserDto }>("/api/auth/register", "POST", {
      fullName: data.fullName,
      email: data.email,
      password: data.password,
      phoneNumber: data.phoneNumber,
      ...(data.deviceHash ? { deviceHash: data.deviceHash } : {}),
      institution: data.institution,
      studyLevel: data.studyLevel,
    });
    // /register creates the account without setting a session cookie; log in immediately so
    // protected routes (/api/library/*, /api/me) receive the session cookie.
    const payload = await liveJson<BackendLoginResponse>("/api/auth/login", "POST", {
      email: data.email,
      password: data.password,
    });
    return withSyncedUser(
      toUserProfile(payload.user, {
        mfaPending: Boolean(payload.mfa?.required),
        mfaEnrolled: Boolean(payload.mfa?.enrolled ?? payload.user.mfaEnabled),
      }),
    );
  },
  login: async (data: LoginRequest): Promise<UserProfile> => {
    if (!AUTH_API_LIVE)
      return run<UserProfile>(
        ({ mockApi }) => mockApi.login(data.email, data.password),
        "/api/auth/login",
        "POST",
        data,
      );
    const payload = await liveJson<BackendLoginResponse>("/api/auth/login", "POST", {
      email: data.email,
      password: data.password,
    });
    return withSyncedUser(
      toUserProfile(payload.user, {
        mfaPending: Boolean(payload.mfa?.required),
        mfaEnrolled: Boolean(payload.mfa?.enrolled ?? payload.user.mfaEnabled),
      }),
    );
  },
  verifyMfa: async (code: string): Promise<UserProfile> => {
    if (!AUTH_API_LIVE) throw new Error("Two-step verification requires live authentication.");
    const payload = await liveJson<{ user: BackendUserDto }>("/api/auth/mfa/verify", "POST", {
      code,
    });
    return withSyncedUser(toUserProfile(payload.user, { mfaPending: false, mfaEnrolled: true }));
  },
  setupMfa: async (): Promise<BackendMfaSetupResponse> => {
    if (!AUTH_API_LIVE) throw new Error("Two-step verification requires live authentication.");
    return liveJson<BackendMfaSetupResponse>("/api/auth/mfa/setup", "POST");
  },
  enableMfa: async (code: string): Promise<BackendMfaEnableResponse> => {
    if (!AUTH_API_LIVE) throw new Error("Two-step verification requires live authentication.");
    return liveJson<BackendMfaEnableResponse>("/api/auth/mfa/enable", "POST", { code });
  },
  verifyEmail: async (otp: string, email?: string): Promise<UserProfile> => {
    if (!AUTH_API_LIVE) throw new Error("Email verification requires live authentication.");
    const payload = await liveJson<{ user: BackendUserDto }>("/api/auth/verify-email", "POST", {
      otp: otp.trim(),
      ...(email?.trim() ? { email: email.trim().toLowerCase() } : {}),
    });
    return withSyncedUser(toUserProfile(payload.user));
  },
  resendVerification: async (): Promise<{ delivered: boolean }> => {
    if (!AUTH_API_LIVE) return { delivered: false };
    return liveJson<{ delivered: boolean }>("/api/auth/resend-verification", "POST");
  },
  resetPassword: async (token: string, password: string): Promise<{ ok: boolean }> => {
    if (!AUTH_API_LIVE) throw new Error("Password reset requires live authentication.");
    return liveJson<{ ok: boolean }>("/api/auth/reset-password", "POST", { token, password });
  },
  demoLogin: (role: UserRole) => {
    if (AUTH_API_LIVE || !USE_MOCK_API)
      return Promise.reject(new Error("Demo accounts are disabled."));
    return run<UserProfile>(({ mockApi }) => mockApi.login("", "", role), "/api/auth/login");
  },
  switchDemoRole: (role: UserRole) => {
    if (AUTH_API_LIVE || !USE_MOCK_API)
      return Promise.reject(new Error("Demo role switching is disabled."));
    return run<UserProfile>(({ mockApi }) => mockApi.switchRole(role), "/api/auth/me");
  },
  logout: async () => {
    if (!AUTH_API_LIVE)
      return run<void>(({ mockApi }) => mockApi.logout(), "/api/auth/logout", "POST");
    await liveJson<{ ok: boolean }>("/api/auth/logout", "POST");
    if (USE_MOCK_API) {
      const { syncLiveSessionUser } = await loadMocks();
      syncLiveSessionUser(null);
    }
  },
  forgotPassword: async (email: string): Promise<{ message: string }> => {
    if (!AUTH_API_LIVE)
      return run<{ message: string }>(
        ({ mockApi }) => mockApi.forgotPassword(),
        "/api/auth/forgot-password",
        "POST",
        { email },
      );
    await liveJson<{ delivered: boolean }>("/api/auth/forgot-password", "POST", { email });
    return { message: "If an account exists for that email, a reset link has been sent." };
  },
  getUnits: async (): Promise<LegalUnit[]> => {
    if (!STUDY_API_LIVE) return run<LegalUnit[]>(({ mockApi }) => mockApi.getUnits(), "/api/units");
    try {
      const units = (await liveJson<{ data: LegalUnit[] }>("/api/units")).data;
      void cacheUnits(units);
      return units;
    } catch (err) {
      const cached = await getOfflineUnits();
      if (cached) return cached;
      throw err;
    }
  },
  getChats: async (): Promise<ChatSession[]> =>
    AI_API_LIVE
      ? (await liveJson<{ data: ChatSession[] }>("/api/chats")).data
      : run<ChatSession[]>(({ mockApi }) => mockApi.getChats(), "/api/chats"),
  getChat: async (id: string): Promise<ChatSession> =>
    AI_API_LIVE
      ? (await liveJson<{ data: ChatSession }>(`/api/chats/${encodeURIComponent(id)}`)).data
      : run<ChatSession>(
          ({ mockApi }) => mockApi.getChat(id),
          `/api/chats/${encodeURIComponent(id)}`,
        ),
  deleteChat: async (id: string): Promise<void> =>
    AI_API_LIVE
      ? liveJson<void>(`/api/chats/${encodeURIComponent(id)}`, "DELETE")
      : run<void>(
          ({ mockApi }) => mockApi.deleteChat(id),
          `/api/chats/${encodeURIComponent(id)}`,
          "DELETE",
        ),
  askTutor: async (data: AskTutorRequest): Promise<AskTutorResponse> =>
    AI_API_LIVE
      ? (await liveJson<{ data: AskTutorResponse }>("/api/chat/ask", "POST", data)).data
      : run<AskTutorResponse>(
          ({ mockApi }) => mockApi.askTutor(data),
          "/api/chat/ask",
          "POST",
          data,
        ),
  /**
   * Streamed variant of askTutor (server-sent events). Text arrives through onDelta as a live
   * preview; the returned response is the persisted, verified answer and replaces the preview.
   * Falls back to the plain request when streaming is unavailable.
   */
  askTutorStream: async (
    data: AskTutorRequest,
    handlers: AskTutorStreamHandlers = {},
  ): Promise<AskTutorResponse> => {
    if (!AI_API_LIVE) return api.askTutor(data);
    let payloadBody: unknown = data;
    if (data.file && typeof FormData !== "undefined") {
      const form = new FormData();
      form.append("question", data.question);
      form.append("unitId", data.unitId);
      form.append("mode", data.mode);
      if (data.language) form.append("language", data.language);
      if (data.chatId) form.append("chatId", data.chatId);
      form.append("file", data.file);
      payloadBody = form;
    }
    const response = await liveFetch("/api/chat/ask/stream", "POST", payloadBody, {
      signal: handlers.signal,
    });
    if (!response.ok) throw await readApiError(response);
    if (!response.body) return api.askTutor(data);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let final: AskTutorResponse | null = null;
    const handle = (event: string, payload: string) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(payload);
      } catch {
        return;
      }
      const body = parsed as {
        stage?: string;
        detail?: string;
        text?: string;
        message?: string;
        data?: AskTutorResponse;
      };
      if (event === "status" && body.stage) handlers.onStatus?.(body.stage, body.detail);
      else if (event === "delta" && body.text) handlers.onDelta?.(body.text);
      else if (event === "final" && body.data) final = body.data;
      else if (event === "error") {
        throw new Error(body.message ?? "The answer stream failed. Please try again.");
      }
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let split: number;
      while ((split = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);
        const event = /^event: (.+)$/m.exec(block)?.[1] ?? "message";
        const payload = /^data: (.*)$/m.exec(block)?.[1];
        if (payload) handle(event, payload);
      }
    }
    if (!final) throw new Error("The answer stream ended early. Please try again.");
    return final;
  },
  flagAnswer: async (data: FlagAnswerRequest): Promise<FlaggedItem> =>
    AI_API_LIVE
      ? (
          await liveJson<{ data: FlaggedItem }>(
            `/api/chats/${encodeURIComponent(data.messageId)}/flag`,
            "POST",
            data,
          )
        ).data
      : run<FlaggedItem>(
          ({ mockApi }) => mockApi.flagAnswer(data),
          `/api/chats/${encodeURIComponent(data.messageId)}/flag`,
          "POST",
          data,
        ),
  getBriefs: async (): Promise<CaseBrief[]> => {
    if (!STUDY_API_LIVE)
      return run<CaseBrief[]>(({ mockApi }) => mockApi.getBriefs(), "/api/briefs");
    try {
      const briefs = (await liveJson<{ data: CaseBrief[] }>("/api/briefs")).data;
      void cacheBriefs(briefs);
      return briefs;
    } catch (err) {
      const cached = await getOfflineBriefs();
      if (cached) return cached;
      throw err;
    }
  },
  getBrief: async (id: string): Promise<CaseBrief> => {
    if (!STUDY_API_LIVE)
      return run<CaseBrief>(
        ({ mockApi }) => mockApi.getBrief(id),
        `/api/briefs/${encodeURIComponent(id)}`,
      );
    try {
      const brief = (await liveJson<{ data: CaseBrief }>(`/api/briefs/${encodeURIComponent(id)}`))
        .data;
      void cacheBriefs([brief]);
      return brief;
    } catch (err) {
      const cached = await getOfflineBrief(id);
      if (cached) return cached;
      throw err;
    }
  },
  getDocuments: async (): Promise<CorpusDocument[]> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: CorpusDocument[] }>("/api/admin/documents")).data
      : run<CorpusDocument[]>(({ mockApi }) => mockApi.getDocuments(), "/api/admin/documents"),
  addDocument: async (data: DocumentMetadataRequest): Promise<CorpusDocument> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: CorpusDocument }>("/api/admin/documents", "POST", data)).data
      : run<CorpusDocument>(
          ({ mockApi }) => mockApi.addDocument(data),
          "/api/admin/documents",
          "POST",
          data,
        ),
  updateDocument: async (id: string, patch: UpdateDocumentRequest): Promise<CorpusDocument> => {
    if (!ADMIN_API_LIVE) {
      return run<CorpusDocument>(
        ({ mockApi }) => mockApi.updateDocument(id, patch),
        `/api/admin/documents/${encodeURIComponent(id)}`,
        "PATCH",
        patch,
      );
    }
    const payload: Record<string, unknown> = { ...patch };
    if ("treatment" in patch && patch.treatment === undefined) {
      payload["treatment"] = null;
    }
    return (
      await liveJson<{ data: CorpusDocument }>(
        `/api/admin/documents/${encodeURIComponent(id)}`,
        "PATCH",
        payload,
      )
    ).data;
  },
  deleteDocument: async (id: string): Promise<void> => {
    if (ADMIN_API_LIVE) {
      await liveJson<void>(`/api/admin/documents/${encodeURIComponent(id)}`, "DELETE");
      return;
    }
    return run<void>(
      ({ mockApi }) => mockApi.deleteDocument(id),
      `/api/admin/documents/${encodeURIComponent(id)}`,
      "DELETE",
    );
  },
  getFlags: async (): Promise<FlaggedItem[]> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: FlaggedItem[] }>("/api/admin/flags")).data
      : run<FlaggedItem[]>(({ mockApi }) => mockApi.getFlags(), "/api/admin/flags"),
  getFlagAssignees: async (): Promise<{ id: string; name: string; role: string }[]> =>
    ADMIN_API_LIVE
      ? (
          await liveJson<{ data: { id: string; name: string; role: string }[] }>(
            "/api/admin/flags/assignees",
          )
        ).data
      : (await loadMocks()).study
          .getUsers()
          .filter((u) => u.role !== "student" && u.status === "active")
          .map((u) => ({ id: u.id, name: u.name, role: u.role })),
  reviewFlag: async (id: string, data: ReviewFlagRequest): Promise<FlaggedItem> =>
    ADMIN_API_LIVE
      ? (
          await liveJson<{ data: FlaggedItem }>(
            `/api/admin/flags/${encodeURIComponent(id)}`,
            "PATCH",
            data,
          )
        ).data
      : run<FlaggedItem>(
          ({ mockApi }) => mockApi.reviewFlag(id, data),
          `/api/admin/flags/${encodeURIComponent(id)}`,
          "PATCH",
          data,
        ),
  updateProfile: async (data: UpdateProfileRequest): Promise<UserProfile> => {
    if (!AUTH_API_LIVE)
      return run<UserProfile>(
        ({ mockApi }) => mockApi.updateProfile(data),
        "/api/me",
        "PATCH",
        data,
      );
    // `institution` has no column in Phase 3 and would be rejected by the strict schema.
    const patch: BackendProfilePatch = {};
    if (data.fullName !== undefined) patch.fullName = data.fullName;
    if (data.studyLevel !== undefined) patch.studyLevel = data.studyLevel;
    if (data.language !== undefined) patch.language = data.language.toUpperCase();
    if (data.lowDataMode !== undefined) patch.lowDataMode = data.lowDataMode;
    const payload = await liveJson<{ user: BackendUserDto }>("/api/me", "PATCH", patch);
    return withSyncedUser(toUserProfile(payload.user));
  },
  // Case briefs, citation graph, saved library and offline packs
  getCitationGraph: async (id: string): Promise<CitationGraphData> =>
    STUDY_API_LIVE
      ? (await liveJson<{ data: CitationGraphData }>(`/api/graph/${encodeURIComponent(id)}`)).data
      : run<CitationGraphData>(
          ({ study }) => study.getCitationGraph(id),
          `/api/graph/${encodeURIComponent(id)}`,
        ),
  markBriefStudied: async (id: string): Promise<void> => {
    if (STUDY_API_LIVE) {
      await liveJson<{ ok: boolean }>(`/api/briefs/${encodeURIComponent(id)}/studied`, "POST");
      return;
    }
    return run<void>(
      ({ study }) => study.markStudied(id),
      `/api/briefs/${encodeURIComponent(id)}/studied`,
      "POST",
    );
  },
  getSavedLibrary: async (): Promise<SavedLibrary> => {
    if (!STUDY_API_LIVE)
      return run<SavedLibrary>(({ study }) => study.getSavedLibrary(), "/api/library");
    try {
      const library = (await liveJson<{ data: SavedLibrary }>("/api/library")).data;
      void cacheSavedLibrary(library);
      return library;
    } catch (err) {
      const cached = await getOfflineSavedLibrary();
      if (cached) return cached;
      throw err;
    }
  },
  toggleBookmark: async (sourceId: string): Promise<string[]> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: string[] }>(
            `/api/library/bookmarks/${encodeURIComponent(sourceId)}`,
            "PUT",
          )
        ).data
      : run<string[]>(
          ({ study }) => study.toggleBookmark(sourceId),
          `/api/library/bookmarks/${encodeURIComponent(sourceId)}`,
          "PUT",
        ),
  toggleOfflineSource: async (sourceId: string): Promise<string[]> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: string[] }>(
            `/api/library/offline/${encodeURIComponent(sourceId)}`,
            "PUT",
          )
        ).data
      : run<string[]>(
          ({ study }) => study.toggleOfflineSource(sourceId),
          `/api/library/offline/${encodeURIComponent(sourceId)}`,
          "PUT",
        ),
  addNote: async (targetId: string, body: string): Promise<SavedNote> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: SavedNote }>("/api/library/notes", "POST", {
            targetId,
            body,
          })
        ).data
      : run<SavedNote>(({ study }) => study.addNote(targetId, body), "/api/library/notes", "POST", {
          targetId,
          body,
        }),
  noteFromAnswer: async (
    messageId: string,
    title?: string,
    fallbackBody?: string,
  ): Promise<SavedNote> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: SavedNote }>("/api/library/notes/from-answer", "POST", {
            messageId,
            ...(title ? { title } : {}),
          })
        ).data
      : run<SavedNote>(
          ({ study }) => study.addNote("study-notes", fallbackBody || `Study notes for ${title || "answer"}`),
          "/api/library/notes/from-answer",
          "POST",
          { messageId, ...(title ? { title } : {}) },
        ),
  deleteNote: async (id: string): Promise<void> =>
    STUDY_API_LIVE
      ? liveJson<void>(`/api/library/notes/${encodeURIComponent(id)}`, "DELETE")
      : run<void>(
          ({ study }) => study.deleteNote(id),
          `/api/library/notes/${encodeURIComponent(id)}`,
          "DELETE",
        ),
  downloadOfflinePack: async (unitId: string): Promise<OfflinePack> => {
    if (!STUDY_API_LIVE) {
      return run<OfflinePack>(
        ({ study }) => study.downloadOfflinePack(unitId),
        `/api/units/${encodeURIComponent(unitId)}/offline-pack`,
        "POST",
      );
    }
    const pack = (
      await liveJson<{ data: OfflinePack }>(
        `/api/units/${encodeURIComponent(unitId)}/offline-pack`,
        "POST",
      )
    ).data;
    try {
      const [units, allBriefs] = await Promise.all([api.getUnits(), api.getBriefs()]);
      const unit = units.find((u) => u.id === unitId);
      if (unit) {
        await saveOfflineUnitPack({
          unitId,
          unit,
          briefs: allBriefs.filter((b) => b.unitId === unitId),
          savedAt: pack.savedAt,
          sizeKb: pack.sizeKb,
        });
      }
    } catch {
      // Metadata is still saved on the server even if browser IndexedDB is unavailable.
    }
    return pack;
  },
  removeOfflinePack: async (unitId: string): Promise<void> => {
    if (!STUDY_API_LIVE) {
      return run<void>(
        ({ study }) => study.removeOfflinePack(unitId),
        `/api/units/${encodeURIComponent(unitId)}/offline-pack`,
        "DELETE",
      );
    }
    await liveJson<void>(`/api/units/${encodeURIComponent(unitId)}/offline-pack`, "DELETE");
    await removeOfflineUnitPack(unitId);
  },
  // Practice lab
  getQuiz: async (unitId: string): Promise<QuizQuestion[]> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: QuizQuestion[] }>(
            `/api/quizzes?unit=${encodeURIComponent(unitId)}`,
          )
        ).data
      : run<QuizQuestion[]>(
          ({ study }) => study.getQuiz(unitId),
          `/api/quizzes?unit=${encodeURIComponent(unitId)}`,
        ),
  submitQuiz: async (data: QuizSubmissionRequest): Promise<QuizSubmissionResult> =>
    STUDY_API_LIVE
      ? (await liveJson<{ data: QuizSubmissionResult }>("/api/quizzes/submit", "POST", data)).data
      : run<QuizSubmissionResult>(
          ({ study }) => study.submitQuiz(data),
          "/api/quizzes/submit",
          "POST",
          data,
        ),
  getPastPapers: async (): Promise<PastPaperQuestion[]> =>
    STUDY_API_LIVE
      ? (await liveJson<{ data: PastPaperQuestion[] }>("/api/past-papers")).data
      : run<PastPaperQuestion[]>(({ study }) => study.getPastPapers(), "/api/past-papers"),
  solvePastPaper: async (paperId: string): Promise<import("@/types/api").PastPaperSolveResponse> =>
    (
      await liveJson<{ data: import("@/types/api").PastPaperSolveResponse }>(
        `/api/past-papers/${encodeURIComponent(paperId)}/solve`,
        "POST",
      )
    ).data,
  overridePastPaperSolution: async (
    paperId: string,
    solution: string,
  ): Promise<{ paperId: string; cached: boolean; solution: string; cachedAt: string }> =>
    (
      await liveJson<{
        data: { paperId: string; cached: boolean; solution: string; cachedAt: string };
      }>(`/api/admin/past-papers/${encodeURIComponent(paperId)}/solution`, "PUT", { solution })
    ).data,
  reviewIrac: async (data: IracReviewRequest): Promise<IracReviewResponse> =>
    STUDY_API_LIVE
      ? (await liveJson<{ data: IracReviewResponse }>("/api/irac/review", "POST", data)).data
      : run<IracReviewResponse>(
          ({ study }) => study.reviewIrac(data),
          "/api/irac/review",
          "POST",
          data,
        ),
  getIracAttempts: async (): Promise<IracAttempt[]> =>
    STUDY_API_LIVE
      ? (await liveJson<{ data: IracAttempt[] }>("/api/irac/attempts")).data
      : [],
  deleteIracAttempt: async (id: string): Promise<void> => {
    if (STUDY_API_LIVE) {
      await liveJson(`/api/irac/attempts/${encodeURIComponent(id)}`, "DELETE");
    }
  },
  addGroupCard: async (groupId: string, front: string, back: string): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/deck`,
            "POST",
            { front, back },
          )
        ).data
      : run<StudyGroup>(
          ({ study }) => study.addGroupCard(groupId, front, back),
          `/api/groups/${encodeURIComponent(groupId)}/deck`,
          "POST",
          { front, back },
        ),
  reviewGroupCard: async (
    groupId: string,
    cardId: string,
    correct: boolean,
  ): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/deck/${encodeURIComponent(cardId)}/review`,
            "POST",
            { correct },
          )
        ).data
      : run<StudyGroup>(
          ({ study }) => study.reviewGroupCard(groupId, cardId, correct),
          `/api/groups/${encodeURIComponent(groupId)}/deck/${encodeURIComponent(cardId)}/review`,
          "POST",
          { correct },
        ),
  startGroupMoot: async (groupId: string, problemId: string): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/moots`,
            "POST",
            { problemId },
          )
        ).data
      : run<StudyGroup>(
          ({ study }) => study.startGroupMoot(groupId, problemId),
          `/api/groups/${encodeURIComponent(groupId)}/moots`,
          "POST",
          { problemId },
        ),
  setGroupMootSeat: async (
    groupId: string,
    mootId: string,
    seat: GroupMootSeat,
    memberId: string,
  ): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/seats`,
            "PUT",
            { seat, memberId },
          )
        ).data
      : run<StudyGroup>(
          ({ study }) => study.setGroupMootSeat(groupId, mootId, seat, memberId),
          `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/seats`,
          "PUT",
          { seat, memberId },
        ),
  beginGroupMoot: async (groupId: string, mootId: string): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/begin`,
            "POST",
          )
        ).data
      : run<StudyGroup>(
          ({ study }) => study.beginGroupMoot(groupId, mootId),
          `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/begin`,
          "POST",
        ),
  closeGroupMoot: async (
    groupId: string,
    mootId: string,
    payload?: {
      draftSubmission?: string;
      draftVerdict?: { appellantScore: number; respondentScore: number; comment: string };
    },
  ): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/close`,
            "POST",
            payload ?? {},
          )
        ).data
      : run<StudyGroup>(
          ({ study }) => study.closeGroupMoot(groupId, mootId),
          `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/close`,
          "POST",
          payload ?? {},
        ),
  submitGroupMootTurn: async (
    groupId: string,
    mootId: string,
    text: string,
    demoDraft = false,
  ): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/turns`,
            "POST",
            { text, demoDraft },
          )
        ).data
      : run<StudyGroup>(
          ({ study }) => study.submitGroupMootTurn(groupId, mootId, text, demoDraft),
          `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/turns`,
          "POST",
          { text, demoDraft },
        ),
  submitGroupMootVerdict: async (
    groupId: string,
    mootId: string,
    appellantScore: number,
    respondentScore: number,
    comment: string,
    demoDraft = false,
  ): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/verdict`,
            "POST",
            { appellantScore, respondentScore, comment, demoDraft },
          )
        ).data
      : run<StudyGroup>(
          ({ study }) =>
            study.submitGroupMootVerdict(
              groupId,
              mootId,
              appellantScore,
              respondentScore,
              comment,
              demoDraft,
            ),
          `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/verdict`,
          "POST",
          { appellantScore, respondentScore, comment, demoDraft },
        ),
  // Moot court
  getMootProblems: async (): Promise<MootProblem[]> =>
    STUDY_API_LIVE
      ? (await liveJson<{ data: MootProblem[] }>("/api/moot/problems")).data
      : run<MootProblem[]>(({ study }) => study.getMootProblems(), "/api/moot/problems"),
  getMootSessions: async (): Promise<MootSession[]> =>
    AI_API_LIVE
      ? (await liveJson<{ data: MootSession[] }>("/api/moot/sessions")).data
      : run<MootSession[]>(({ study }) => study.getMootSessions(), "/api/moot/sessions"),
  startMoot: async (problemId: string, side: MootSide): Promise<MootSession> =>
    AI_API_LIVE
      ? (
          await liveJson<{ data: MootSession }>("/api/moot/sessions", "POST", {
            problemId,
            side,
          })
        ).data
      : run<MootSession>(
          ({ study }) => study.startMoot(problemId, side),
          "/api/moot/sessions",
          "POST",
          {
            problemId,
            side,
          },
        ),
  submitMootRound: async (data: MootSubmitRequest): Promise<MootSession> =>
    AI_API_LIVE
      ? (
          await liveJson<{ data: MootSession }>(
            `/api/moot/sessions/${encodeURIComponent(data.sessionId)}/rounds`,
            "POST",
            data,
          )
        ).data
      : run<MootSession>(
          ({ study }) => study.submitMootRound(data),
          `/api/moot/sessions/${encodeURIComponent(data.sessionId)}/rounds`,
          "POST",
          data,
        ),
  deleteMootSession: async (id: string): Promise<void> =>
    AI_API_LIVE
      ? liveJson<void>(`/api/moot/sessions/${encodeURIComponent(id)}`, "DELETE")
      : run<void>(
          ({ study }) => study.deleteMootSession(id),
          `/api/moot/sessions/${encodeURIComponent(id)}`,
          "DELETE",
        ),
  // Revision
  getFlashcards: async (): Promise<FlashcardItem[]> =>
    STUDY_API_LIVE
      ? (await liveJson<{ data: FlashcardItem[] }>("/api/flashcards")).data
      : run<FlashcardItem[]>(({ study }) => study.getFlashcards(), "/api/flashcards"),
  rateFlashcard: async (id: string, rating: FlashcardRating): Promise<FlashcardItem> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: FlashcardItem }>(
            `/api/flashcards/${encodeURIComponent(id)}/rate`,
            "POST",
            { rating },
          )
        ).data
      : run<FlashcardItem>(
          ({ study }) => study.rateFlashcard(id, rating),
          `/api/flashcards/${encodeURIComponent(id)}/rate`,
          "POST",
          { rating },
        ),
  createFlashcard: async (data: CreateFlashcardRequest): Promise<FlashcardItem> =>
    STUDY_API_LIVE
      ? (await liveJson<{ data: FlashcardItem }>("/api/flashcards", "POST", data)).data
      : run<FlashcardItem>(
          ({ study }) => study.createFlashcard(data),
          "/api/flashcards",
          "POST",
          data,
        ),
  flashcardsFromAnswer: async (messageId: string): Promise<{ created: number }> => {
    if (!STUDY_API_LIVE) {
      return run<{ created: number }>(
        ({ study }) => study.createFlashcardsFromMessage(messageId),
        "/api/flashcards/from-answer",
        "POST",
        { messageId },
      );
    }
    let sourceIds: string[] | undefined;
    if (USE_MOCK_API && !AI_API_LIVE) {
      try {
        const { mockApi } = await loadMocks();
        sourceIds = mockApi
          .getChats()
          .flatMap((c) => c.messages)
          .find((m) => m.id === messageId)
          ?.sources?.map((s) => s.id);
      } catch {
        sourceIds = undefined;
      }
    }
    return (
      await liveJson<{ data: { created: number } }>("/api/flashcards/from-answer", "POST", {
        messageId,
        ...(sourceIds?.length ? { sourceIds } : {}),
      })
    ).data;
  },
  flashcardsFromBrief: async (briefId: string): Promise<{ created: number }> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: { created: number } }>("/api/flashcards/from-brief", "POST", {
            briefId,
          })
        ).data
      : run<{ created: number }>(
          ({ study }) => study.createFlashcardsFromBrief(briefId),
          "/api/flashcards/from-brief",
          "POST",
          { briefId },
        ),
  getProgress: async (): Promise<RevisionProgressSummary> =>
    STUDY_API_LIVE
      ? (await liveJson<{ data: RevisionProgressSummary }>("/api/revision/progress")).data
      : run<RevisionProgressSummary>(({ study }) => study.getProgress(), "/api/revision/progress"),
  // Study groups
  getGroups: async (): Promise<StudyGroup[]> =>
    STUDY_API_LIVE
      ? (await liveJson<{ data: StudyGroup[] }>("/api/groups")).data
      : run<StudyGroup[]>(({ study }) => study.getGroups(), "/api/groups"),
  createGroup: async (name: string, unitId: string): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (await liveJson<{ data: StudyGroup }>("/api/groups", "POST", { name, unitId })).data
      : run<StudyGroup>(({ study }) => study.createGroup(name, unitId), "/api/groups", "POST", {
          name,
          unitId,
        }),
  joinGroup: async (code: string): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (await liveJson<{ data: StudyGroup }>("/api/groups/join", "POST", { code })).data
      : run<StudyGroup>(({ study }) => study.joinGroup(code), "/api/groups/join", "POST", { code }),
  toggleGroupReading: async (groupId: string, itemId: string): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/reading/${encodeURIComponent(itemId)}`,
            "PUT",
          )
        ).data
      : run<StudyGroup>(
          ({ study }) => study.toggleGroupReading(groupId, itemId),
          `/api/groups/${encodeURIComponent(groupId)}/reading/${encodeURIComponent(itemId)}`,
          "PUT",
        ),
  addGroupReading: async (groupId: string, title: string): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/reading`,
            "POST",
            { title },
          )
        ).data
      : run<StudyGroup>(
          ({ study }) => study.addGroupReading(groupId, title),
          `/api/groups/${encodeURIComponent(groupId)}/reading`,
          "POST",
          { title },
        ),
  addGroupNote: async (groupId: string, text: string, briefId?: string): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/notes`,
            "POST",
            { text, ...(briefId ? { briefId } : {}) },
          )
        ).data
      : run<StudyGroup>(
          ({ study }) => study.addGroupNote(groupId, text, briefId),
          `/api/groups/${encodeURIComponent(groupId)}/notes`,
          "POST",
          { text, briefId },
        ),
  postGroupMessage: async (
    groupId: string,
    text: string,
    sourceId?: string,
  ): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/messages`,
            "POST",
            { text, ...(sourceId ? { sourceId } : {}) },
          )
        ).data
      : run<StudyGroup>(
          ({ study }) => study.postGroupMessage(groupId, text, sourceId),
          `/api/groups/${encodeURIComponent(groupId)}/messages`,
          "POST",
          { text, sourceId },
        ),
  leaveGroup: async (groupId: string): Promise<void> => {
    if (STUDY_API_LIVE) {
      await liveJson<void>(`/api/groups/${encodeURIComponent(groupId)}/leave`, "POST");
      return;
    }
    return run<void>(
      ({ study }) => study.leaveGroup(groupId),
      `/api/groups/${encodeURIComponent(groupId)}/leave`,
      "POST",
    );
  },
  deleteGroup: async (groupId: string): Promise<void> => {
    if (STUDY_API_LIVE) {
      await liveJson<void>(`/api/groups/${encodeURIComponent(groupId)}`, "DELETE");
      return;
    }
    return run<void>(
      ({ study }) => study.deleteGroup(groupId),
      `/api/groups/${encodeURIComponent(groupId)}`,
      "DELETE",
    );
  },
  transferGroupOwner: async (groupId: string, memberId: string): Promise<StudyGroup> =>
    STUDY_API_LIVE
      ? (
          await liveJson<{ data: StudyGroup }>(
            `/api/groups/${encodeURIComponent(groupId)}/transfer-owner`,
            "POST",
            { memberId },
          )
        ).data
      : run<StudyGroup>(
          ({ study }) => study.transferGroupOwner(groupId, memberId),
          `/api/groups/${encodeURIComponent(groupId)}/transfer-owner`,
          "POST",
          { memberId },
        ),
  // Lecturer portal v2 (classes, assignments, exams, marking, insights, review, announcements)
  getLecturerOverview: async (): Promise<LecturerOverview> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: LecturerOverview }>("/api/lecturer/overview")).data
      : run<LecturerOverview>(({ lec }) => lec.getLecturerOverview(), "/api/lecturer/overview"),
  getClasses: async (): Promise<LecturerClass[]> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: LecturerClass[] }>("/api/lecturer/classes")).data
      : run<LecturerClass[]>(({ lec }) => lec.getClasses(), "/api/lecturer/classes"),
  createClass: async (d: CreateClassRequest): Promise<LecturerClass> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: LecturerClass }>("/api/lecturer/classes", "POST", d)).data
      : run<LecturerClass>(({ lec }) => lec.createClass(d), "/api/lecturer/classes", "POST", d),
  updateClass: async (
    id: string,
    d: { archived?: boolean; rotateCode?: boolean; name?: string },
  ): Promise<LecturerClass> =>
    LECTURER_API_LIVE
      ? (
          await liveJson<{ data: LecturerClass }>(
            `/api/lecturer/classes/${encodeURIComponent(id)}`,
            "PATCH",
            d,
          )
        ).data
      : run<LecturerClass>(
          ({ lec }) => lec.updateClass(id, d),
          `/api/lecturer/classes/${encodeURIComponent(id)}`,
          "PATCH",
          d,
        ),
  setStudent: async (
    classId: string,
    studentId: string,
    action: "mute" | "unmute" | "remove",
  ): Promise<LecturerClass> =>
    LECTURER_API_LIVE
      ? (
          await liveJson<{ data: LecturerClass }>(
            `/api/lecturer/classes/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}`,
            "POST",
            { action },
          )
        ).data
      : run<LecturerClass>(
          ({ lec }) => lec.setStudent(classId, studentId, action),
          `/api/lecturer/classes/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}`,
          "POST",
          { action },
        ),
  getLecturerAssignments: async (): Promise<LecturerAssignment[]> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: LecturerAssignment[] }>("/api/lecturer/v2/assignments")).data
      : run<LecturerAssignment[]>(
          ({ lec }) => lec.getLecturerAssignments(),
          "/api/lecturer/v2/assignments",
        ),
  saveLecturerAssignment: async (d: SaveLecturerAssignmentRequest): Promise<LecturerAssignment> =>
    LECTURER_API_LIVE
      ? (
          await liveJson<{ data: LecturerAssignment }>(
            "/api/lecturer/v2/assignments",
            d.id ? "PUT" : "POST",
            d,
          )
        ).data
      : run<LecturerAssignment>(
          ({ lec }) => lec.saveLecturerAssignment(d),
          "/api/lecturer/v2/assignments",
          d.id ? "PUT" : "POST",
          d,
        ),
  deleteLecturerAssignment: async (id: string): Promise<void> =>
    LECTURER_API_LIVE
      ? liveJson<void>(`/api/lecturer/v2/assignments/${encodeURIComponent(id)}`, "DELETE")
      : run<void>(
          ({ lec }) => lec.deleteLecturerAssignment(id),
          `/api/lecturer/v2/assignments/${encodeURIComponent(id)}`,
          "DELETE",
        ),
  duplicateLecturerAssignment: async (id: string): Promise<LecturerAssignment> =>
    LECTURER_API_LIVE
      ? (
          await liveJson<{ data: LecturerAssignment }>(
            `/api/lecturer/v2/assignments/${encodeURIComponent(id)}/duplicate`,
            "POST",
          )
        ).data
      : run<LecturerAssignment>(
          ({ lec }) => lec.duplicateLecturerAssignment(id),
          `/api/lecturer/v2/assignments/${encodeURIComponent(id)}/duplicate`,
          "POST",
        ),
  nudgeAssignment: async (id: string): Promise<{ notified: number }> =>
    LECTURER_API_LIVE
      ? (
          await liveJson<{ data: { notified: number } }>(
            `/api/lecturer/v2/assignments/${encodeURIComponent(id)}/nudge`,
            "POST",
          )
        ).data
      : run<{ notified: number }>(
          ({ lec }) => lec.nudgeAssignment(id),
          `/api/lecturer/v2/assignments/${encodeURIComponent(id)}/nudge`,
          "POST",
        ),
  getExams: async (): Promise<LecturerExam[]> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: LecturerExam[] }>("/api/lecturer/exams")).data
      : run<LecturerExam[]>(({ lec }) => lec.getExams(), "/api/lecturer/exams"),
  saveExam: async (d: SaveExamRequest): Promise<LecturerExam> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: LecturerExam }>("/api/lecturer/exams", d.id ? "PUT" : "POST", d))
          .data
      : run<LecturerExam>(
          ({ lec }) => lec.saveExam(d),
          "/api/lecturer/exams",
          d.id ? "PUT" : "POST",
          d,
        ),
  releaseExam: async (id: string): Promise<LecturerExam> =>
    LECTURER_API_LIVE
      ? (
          await liveJson<{ data: LecturerExam }>(
            `/api/lecturer/exams/${encodeURIComponent(id)}/release`,
            "POST",
          )
        ).data
      : run<LecturerExam>(
          ({ lec }) => lec.releaseExam(id),
          `/api/lecturer/exams/${encodeURIComponent(id)}/release`,
          "POST",
        ),
  deleteExam: async (id: string): Promise<void> =>
    LECTURER_API_LIVE
      ? liveJson<void>(`/api/lecturer/exams/${encodeURIComponent(id)}`, "DELETE")
      : run<void>(
          ({ lec }) => lec.deleteExam(id),
          `/api/lecturer/exams/${encodeURIComponent(id)}`,
          "DELETE",
        ),
  getSubmissions: async (): Promise<MarkingSubmission[]> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: MarkingSubmission[] }>("/api/lecturer/submissions")).data
      : run<MarkingSubmission[]>(({ lec }) => lec.getSubmissions(), "/api/lecturer/submissions"),
  markSubmission: async (id: string, d: MarkSubmissionRequest): Promise<MarkingSubmission> =>
    LECTURER_API_LIVE
      ? (
          await liveJson<{ data: MarkingSubmission }>(
            `/api/lecturer/submissions/${encodeURIComponent(id)}/mark`,
            "POST",
            d,
          )
        ).data
      : run<MarkingSubmission>(
          ({ lec }) => lec.markSubmission(id, d),
          `/api/lecturer/submissions/${encodeURIComponent(id)}/mark`,
          "POST",
          d,
        ),
  exportMarksCsv: async (classId: string): Promise<string> =>
    LECTURER_API_LIVE
      ? (
          await liveJson<{ data: string }>(
            `/api/lecturer/submissions/export?classId=${encodeURIComponent(classId)}`,
          )
        ).data
      : run<string>(
          ({ lec }) => lec.exportMarksCsv(classId),
          `/api/lecturer/submissions/export?classId=${encodeURIComponent(classId)}`,
        ),
  getClassInsights: async (classId: string, rangeDays: number): Promise<ClassInsights> =>
    LECTURER_API_LIVE
      ? (
          await liveJson<{ data: ClassInsights }>(
            `/api/lecturer/insights?classId=${encodeURIComponent(classId)}&days=${rangeDays}`,
          )
        ).data
      : run<ClassInsights>(
          ({ lec }) => lec.getClassInsights(classId, rangeDays),
          `/api/lecturer/insights?classId=${encodeURIComponent(classId)}&days=${rangeDays}`,
        ),
  getBriefReviews: async (): Promise<BriefReview[]> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: BriefReview[] }>("/api/lecturer/brief-reviews")).data
      : run<BriefReview[]>(({ lec }) => lec.getBriefReviews(), "/api/lecturer/brief-reviews"),
  reviewBrief: async (briefId: string, d: ReviewBriefRequest): Promise<BriefReview> =>
    LECTURER_API_LIVE
      ? (
          await liveJson<{ data: BriefReview }>(
            `/api/lecturer/brief-reviews/${encodeURIComponent(briefId)}`,
            "POST",
            d,
          )
        ).data
      : run<BriefReview>(
          ({ lec }) => lec.reviewBrief(briefId, d),
          `/api/lecturer/brief-reviews/${encodeURIComponent(briefId)}`,
          "POST",
          d,
        ),
  getMaterials: async (): Promise<LecturerMaterial[]> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: LecturerMaterial[] }>("/api/lecturer/materials")).data
      : run<LecturerMaterial[]>(({ lec }) => lec.getMaterials(), "/api/lecturer/materials"),
  addMaterial: async (classId: string, title: string): Promise<LecturerMaterial> =>
    LECTURER_API_LIVE
      ? (
          await liveJson<{ data: LecturerMaterial }>("/api/lecturer/materials", "POST", {
            classId,
            title,
          })
        ).data
      : run<LecturerMaterial>(
          ({ lec }) => lec.addMaterial(classId, title),
          "/api/lecturer/materials",
          "POST",
          { classId, title },
        ),
  sendMaterialToAdmin: async (id: string): Promise<LecturerMaterial> =>
    LECTURER_API_LIVE
      ? (
          await liveJson<{ data: LecturerMaterial }>(
            `/api/lecturer/materials/${encodeURIComponent(id)}/submit`,
            "POST",
          )
        ).data
      : run<LecturerMaterial>(
          ({ lec }) => lec.sendMaterialToAdmin(id),
          `/api/lecturer/materials/${encodeURIComponent(id)}/submit`,
          "POST",
        ),
  getAnnouncements: async (): Promise<Announcement[]> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: Announcement[] }>("/api/lecturer/announcements")).data
      : run<Announcement[]>(({ lec }) => lec.getAnnouncements(), "/api/lecturer/announcements"),
  createAnnouncement: async (d: CreateAnnouncementRequest): Promise<Announcement> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: Announcement }>("/api/lecturer/announcements", "POST", d)).data
      : run<Announcement>(
          ({ lec }) => lec.createAnnouncement(d),
          "/api/lecturer/announcements",
          "POST",
          d,
        ),
  deleteAnnouncement: async (id: string): Promise<void> =>
    LECTURER_API_LIVE
      ? liveJson<void>(`/api/lecturer/announcements/${encodeURIComponent(id)}`, "DELETE")
      : run<void>(
          ({ lec }) => lec.deleteAnnouncement(id),
          `/api/lecturer/announcements/${encodeURIComponent(id)}`,
          "DELETE",
        ),
  getLecturerSettings: async (): Promise<LecturerSettings> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: LecturerSettings }>("/api/lecturer/settings")).data
      : run<LecturerSettings>(({ lec }) => lec.getLecturerSettings(), "/api/lecturer/settings"),
  saveLecturerSettings: async (d: LecturerSettings): Promise<LecturerSettings> =>
    LECTURER_API_LIVE
      ? (await liveJson<{ data: LecturerSettings }>("/api/lecturer/settings", "PUT", d)).data
      : run<LecturerSettings>(
          ({ lec }) => lec.saveLecturerSettings(d),
          "/api/lecturer/settings",
          "PUT",
          d,
        ),
  // Lecturer portal
  getAssignments: () =>
    run<GroupAssignment[]>(({ study }) => study.getAssignments(), "/api/lecturer/assignments"),
  createAssignment: (data: CreateAssignmentRequest) =>
    run<GroupAssignment>(
      ({ study }) => study.createAssignment(data),
      "/api/lecturer/assignments",
      "POST",
      data,
    ),
  getAnalytics: () =>
    run<LecturerAnalytics>(({ study }) => study.getAnalytics(), "/api/lecturer/analytics"),
  endorseBrief: (id: string, endorsed: boolean) =>
    run<unknown>(
      ({ study }) => study.endorseBrief(id, endorsed),
      `/api/lecturer/briefs/${encodeURIComponent(id)}/endorsement`,
      "PUT",
      { endorsed },
    ),
  // Billing (M-Pesa STK push & subscription state)
  getPricingPlans: async (): Promise<BillingPlan[]> =>
    (await liveJson<{ data: BillingPlan[] }>("/api/billing/plans")).data,
  getSubscription: async (): Promise<SubscriptionStatus> =>
    (await liveJson<{ data: SubscriptionStatus }>("/api/billing/subscription")).data,
  cancelSubscription: async (): Promise<SubscriptionStatus> =>
    (await liveJson<{ data: SubscriptionStatus }>("/api/billing/cancel", "POST")).data,
  initiateStk: async (data: MpesaCheckoutRequest): Promise<MpesaPaymentStatus> =>
    !USE_MOCK_API
      ? (await liveJson<{ data: MpesaPaymentStatus }>("/api/billing/mpesa/stk", "POST", data)).data
      : run<MpesaPaymentStatus>(
          ({ study }) => study.initiateStk(data),
          "/api/billing/mpesa/stk",
          "POST",
          data,
        ),
  getStkStatus: async (checkoutId: string): Promise<MpesaPaymentStatus> =>
    !USE_MOCK_API
      ? (
          await liveJson<{ data: MpesaPaymentStatus }>(
            `/api/billing/mpesa/stk/${encodeURIComponent(checkoutId)}`,
          )
        ).data
      : run<MpesaPaymentStatus>(
          ({ study }) => study.getStkStatus(checkoutId),
          `/api/billing/mpesa/stk/${encodeURIComponent(checkoutId)}`,
        ),
  // Admin
  getSyncLog: async (): Promise<SyncLogEntry[]> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: SyncLogEntry[] }>("/api/admin/sync-log")).data
      : run<SyncLogEntry[]>(({ study }) => study.getSyncLog(), "/api/admin/sync-log"),
  getEval: async (): Promise<EvalRun> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: EvalRun }>("/api/admin/eval")).data
      : run<EvalRun>(({ study }) => study.getEval(), "/api/admin/eval"),
  runEval: async (): Promise<EvalRun> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: EvalRun }>("/api/admin/eval/run", "POST")).data
      : run<EvalRun>(({ study }) => study.runEval(), "/api/admin/eval/run", "POST"),
  getUsers: async (): Promise<AdminUser[]> => {
    if (!ADMIN_API_LIVE) {
      return run<AdminUser[]>(({ study }) => study.getUsers(), "/api/admin/users");
    }
    const [usersRes, instRes] = await Promise.all([
      liveJson<{
        data: {
          id: string;
          fullName: string;
          email: string;
          role: string;
          status: string;
          institutionId: string | null;
          institution?: string | null;
          phoneNumber?: string | null;
          lastLoginAt?: string | null;
        }[];
      }>("/api/admin/users?pageSize=100"),
      liveJson<{ data: Institution[] }>("/api/admin/institutions"),
    ]);
    const instMap = new Map(instRes.data.map((i) => [i.id, i.name]));
    return usersRes.data.map((u) => ({
      id: u.id,
      name: u.fullName,
      email: u.email,
      phoneNumber: u.phoneNumber ?? null,
      role: u.role.toLowerCase() as UserRole,
      status: u.status === "SUSPENDED" ? "suspended" : "active",
      institution:
        (u.institutionId ? instMap.get(u.institutionId) : undefined) ??
        (u.institution?.trim() || "Unassigned"),
      ...(u.lastLoginAt ? { lastActiveAt: u.lastLoginAt } : {}),
    }));
  },
  getAdminPayments: async (params?: {
    status?: string;
    q?: string;
  }): Promise<AdminPaymentsOverview> => {
    if (!ADMIN_API_LIVE) {
      return {
        summary: {
          totalRevenueKes: 0,
          confirmedCount: 0,
          pendingCount: 0,
          failedCount: 0,
          activePaidPasses: 0,
        },
        payments: [],
      };
    }
    const qs = new URLSearchParams();
    if (params?.status && params.status !== "all") qs.set("status", params.status);
    if (params?.q?.trim()) qs.set("q", params.q.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const res = await liveJson<{ data: AdminPaymentsOverview }>(`/api/admin/payments${suffix}`);
    return res.data;
  },
  updateUser: async (
    id: string,
    patch: { role?: UserRole; status?: AdminUser["status"] },
  ): Promise<AdminUser> => {
    if (!ADMIN_API_LIVE) {
      return run<AdminUser>(
        ({ study }) => study.updateAdminUser(id, patch),
        `/api/admin/users/${encodeURIComponent(id)}`,
        "PATCH",
        patch,
      );
    }
    const body: Record<string, string> = {};
    if (patch.role) body["role"] = patch.role.toUpperCase();
    if (patch.status) body["status"] = patch.status.toUpperCase();
    const res = await liveJson<{
      user: {
        id: string;
        fullName: string;
        email: string;
        role: string;
        status: string;
        institutionId: string | null;
        lastLoginAt?: string | null;
      };
    }>(`/api/admin/users/${encodeURIComponent(id)}`, "PATCH", body);
    const u = res.user;
    return {
      id: u.id,
      name: u.fullName,
      email: u.email,
      role: u.role.toLowerCase() as UserRole,
      status: u.status === "SUSPENDED" ? "suspended" : "active",
      institution: "Updated",
      ...(u.lastLoginAt ? { lastActiveAt: u.lastLoginAt } : {}),
    };
  },
  getEvalHistory: async (): Promise<EvalHistoryPoint[]> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: EvalHistoryPoint[] }>("/api/admin/eval/history")).data
      : run<EvalHistoryPoint[]>(({ study }) => study.getEvalHistory(), "/api/admin/eval/history"),
  inviteUser: async (data: InviteUserRequest): Promise<AdminUser> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ user: AdminUser }>("/api/admin/users", "POST", data)).user
      : run<AdminUser>(({ study }) => study.inviteUser(data), "/api/admin/users", "POST", data),
  getUsageSettings: async (): Promise<UsageSettings> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: UsageSettings }>("/api/admin/usage/settings")).data
      : run<UsageSettings>(({ study }) => study.getUsageSettings(), "/api/admin/usage/settings"),
  updateUsageSettings: async (patch: Partial<UsageSettings>): Promise<UsageSettings> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: UsageSettings }>("/api/admin/usage/settings", "PATCH", patch)).data
      : run<UsageSettings>(
          ({ study }) => study.updateUsageSettings(patch),
          "/api/admin/usage/settings",
          "PATCH",
          patch,
        ),
  getInstitutions: async (): Promise<Institution[]> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: Institution[] }>("/api/admin/institutions")).data
      : run<Institution[]>(({ study }) => study.getInstitutions(), "/api/admin/institutions"),
  updateInstitution: async (
    id: string,
    patch: Partial<Pick<Institution, "plan" | "status" | "seatLimit">>,
  ): Promise<Institution> =>
    ADMIN_API_LIVE
      ? (
          await liveJson<{ data: Institution }>(
            `/api/admin/institutions/${encodeURIComponent(id)}`,
            "PATCH",
            patch,
          )
        ).data
      : run<Institution>(
          ({ study }) => study.updateInstitution(id, patch),
          `/api/admin/institutions/${encodeURIComponent(id)}`,
          "PATCH",
          patch,
        ),
  getAuditLog: async (): Promise<AuditEntry[]> => {
    if (!ADMIN_API_LIVE) {
      return run<AuditEntry[]>(({ study }) => study.getAuditEntries(), "/api/admin/audit");
    }
    const res = await liveJson<{
      data: {
        id: string;
        actorLabel: string;
        action: string;
        targetType: string;
        targetId: string | null;
        detail: string;
        createdAt: string;
      }[];
    }>("/api/admin/audit?pageSize=100");
    return res.data.map((a) => ({
      id: a.id,
      at: a.createdAt,
      actor: a.actorLabel,
      action: a.action,
      target: a.targetId || a.targetType,
      detail: a.detail,
    }));
  },
  getUsage: async (): Promise<UsageCostMetrics> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: UsageCostMetrics }>("/api/admin/usage")).data
      : run<UsageCostMetrics>(({ study }) => study.getUsage(), "/api/admin/usage"),
  // Kenya Data Protection Act 2019 controls
  exportStudyData: async (): Promise<StudyDataExport> => {
    if (!AUTH_API_LIVE)
      return run<StudyDataExport>(({ study }) => study.exportStudyData(), "/api/me/export");
    const live = await liveJson<BackendExportResponse>("/api/me/export");
    if (!USE_MOCK_API) {
      return {
        exportedAt: live.exportedAt,
        profile: toUserProfile(live.user),
        notes: [],
        flashcards: [],
        bookmarks: [],
        chats: [],
        offlinePacks: [],
        sessions: live.sessions,
        auditLogs: live.auditLogs,
      };
    }
    const { study } = await loadMocks();
    const local = study.exportStudyData();
    return {
      ...local,
      exportedAt: live.exportedAt,
      profile: toUserProfile(live.user),
      sessions: live.sessions,
      auditLogs: live.auditLogs,
    };
  },
  deleteAccount: async (): Promise<void> => {
    if (!AUTH_API_LIVE) return run<void>(({ study }) => study.deleteAccount(), "/api/me", "DELETE");
    await liveJson<{ requested: boolean }>("/api/me", "DELETE");
    if (USE_MOCK_API) {
      const { study, syncLiveSessionUser } = await loadMocks();
      study.deleteAccount();
      syncLiveSessionUser(null);
    }
  },
  getReviewedAnswers: async (
    unit = "all",
    status = "all",
  ): Promise<{ items: ReviewedAnswerItem[]; counts: ReviewedAnswerCounts }> => {
    if (!AUTH_API_LIVE) {
      return { items: [], counts: { total: 0, approved: 0, draft: 0, needs_fix: 0, held: 0 } };
    }
    const q = new URLSearchParams({ unit, status }).toString();
    return liveJson(`/api/admin/reviewed-answers?${q}`);
  },
  approveReviewedAnswer: async (id: string): Promise<ReviewedAnswerItem> => {
    const res = await liveJson<{ item: ReviewedAnswerItem }>(
      `/api/admin/reviewed-answers/${encodeURIComponent(id)}/approve`,
      "POST",
      {},
    );
    return res.item;
  },
  flagReviewedAnswer: async (
    id: string,
    reviewerNote: string,
    doctrineTopic?: string,
  ): Promise<ReviewedAnswerItem> => {
    const res = await liveJson<{ item: ReviewedAnswerItem }>(
      `/api/admin/reviewed-answers/${encodeURIComponent(id)}/flag`,
      "POST",
      { reviewerNote, ...(doctrineTopic ? { doctrineTopic } : {}) },
    );
    return res.item;
  },
  redraftReviewedAnswer: async (id: string, reviewerNote?: string): Promise<ReviewedAnswerItem> => {
    const res = await liveJson<{ item: ReviewedAnswerItem }>(
      `/api/admin/reviewed-answers/${encodeURIComponent(id)}/redraft`,
      "POST",
      { ...(reviewerNote ? { reviewerNote } : {}) },
    );
    return res.item;
  },
  bulkApproveReviewedAnswers: async (
    unitId: string,
    status: string,
    expectedCount: number,
  ): Promise<{ approvedCount: number }> =>
    liveJson("/api/admin/reviewed-answers/bulk-approve", "POST", {
      unitId,
      status,
      confirmed: true,
      expectedCount,
    }),
  revertLastBulkApproval: async (): Promise<{ revertedCount: number }> =>
    liveJson("/api/admin/reviewed-answers/bulk-approve/revert", "POST", {}),
  getCorpusSuggestions: async (): Promise<CorpusSuggestionItem[]> => {
    if (!AUTH_API_LIVE) return [];
    const res = await liveJson<{ items: CorpusSuggestionItem[] }>("/api/admin/corpus-suggestions");
    return res.items;
  },
  exportNeedsFixCsvUrl: () => `${API_BASE_URL}/api/admin/reviewed-answers/export.csv`,

  // ---- Onus Connect ---------------------------------------------------------------------
  getConnectProfile: async (): Promise<ConnectProfile> =>
    CONNECT_API_LIVE
      ? (await liveJson<{ data: ConnectProfile }>("/api/connect/profile")).data
      : run<ConnectProfile>(({ connect }) => connect.getMyProfile(), "/api/connect/profile"),
  updateConnectProfile: async (patch: UpdateConnectProfileRequest): Promise<ConnectProfile> =>
    CONNECT_API_LIVE
      ? (await liveJson<{ data: ConnectProfile }>("/api/connect/profile", "PUT", patch)).data
      : run<ConnectProfile>(
          ({ connect }) => connect.updateMyProfile(patch),
          "/api/connect/profile",
          "PUT",
          patch,
        ),
  verifyConnectCampus: async (): Promise<ConnectProfile> =>
    CONNECT_API_LIVE
      ? (await liveJson<{ data: ConnectProfile }>("/api/connect/profile/verify", "POST", {})).data
      : run<ConnectProfile>(
          ({ connect }) => connect.verifyCampusProfile(),
          "/api/connect/profile/verify",
          "POST",
          {},
        ),
  getConnectPublicProfile: async (handle: string): Promise<ConnectPublicProfile> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: ConnectPublicProfile }>(
            `/api/connect/profiles/${encodeURIComponent(handle)}`,
          )
        ).data
      : run<ConnectPublicProfile>(
          ({ connect }) => connect.getPublicProfile(handle),
          `/api/connect/profiles/${encodeURIComponent(handle)}`,
        ),
  listConnectRooms: async (type: ConnectRoomType | "all" = "all"): Promise<ConnectRoom[]> =>
    CONNECT_API_LIVE
      ? (await liveJson<{ data: ConnectRoom[] }>(`/api/connect/rooms?type=${type}`)).data
      : run<ConnectRoom[]>(({ connect }) => connect.listRooms(type), `/api/connect/rooms?type=${type}`),
  joinConnectRoom: async (roomId: string): Promise<{ joined: boolean; roomId: string }> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: { joined: boolean; roomId: string } }>(
            `/api/connect/rooms/${encodeURIComponent(roomId)}/join`,
            "POST",
            {},
          )
        ).data
      : run(
          ({ connect }) => connect.joinRoom(roomId),
          `/api/connect/rooms/${encodeURIComponent(roomId)}/join`,
          "POST",
          {},
        ),
  leaveConnectRoom: async (roomId: string): Promise<{ joined: boolean; roomId: string }> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: { joined: boolean; roomId: string } }>(
            `/api/connect/rooms/${encodeURIComponent(roomId)}/join`,
            "DELETE",
          )
        ).data
      : run(
          ({ connect }) => connect.leaveRoom(roomId),
          `/api/connect/rooms/${encodeURIComponent(roomId)}/join`,
          "DELETE",
        ),
  listConnectPosts: async (roomId: string): Promise<ConnectPost[]> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: ConnectPost[] }>(
            `/api/connect/rooms/${encodeURIComponent(roomId)}/posts`,
          )
        ).data
      : run<ConnectPost[]>(
          ({ connect }) => connect.listPosts(roomId),
          `/api/connect/rooms/${encodeURIComponent(roomId)}/posts`,
        ),
  createConnectPost: async (
    roomId: string,
    input: CreateConnectPostRequest,
  ): Promise<{ post: ConnectPost; strippedContactCount: number }> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: { post: ConnectPost; strippedContactCount: number } }>(
            `/api/connect/rooms/${encodeURIComponent(roomId)}/posts`,
            "POST",
            input,
          )
        ).data
      : run(
          ({ connect }) => connect.createPost(roomId, input),
          `/api/connect/rooms/${encodeURIComponent(roomId)}/posts`,
          "POST",
          input,
        ),
  deleteConnectPost: async (postId: string): Promise<{ removed: boolean }> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: { removed: boolean } }>(
            `/api/connect/posts/${encodeURIComponent(postId)}`,
            "DELETE",
          )
        ).data
      : run(
          ({ connect }) => connect.deletePost(postId),
          `/api/connect/posts/${encodeURIComponent(postId)}`,
          "DELETE",
        ),
  reactConnectPost: async (
    postId: string,
    reaction: ConnectReaction,
  ): Promise<{
    postId: string;
    reaction: ConnectReaction;
    active: boolean;
    helpfulCount: number;
    insightfulCount: number;
  }> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{
            data: {
              postId: string;
              reaction: ConnectReaction;
              active: boolean;
              helpfulCount: number;
              insightfulCount: number;
            };
          }>(`/api/connect/posts/${encodeURIComponent(postId)}/reactions`, "PUT", { reaction })
        ).data
      : run(
          ({ connect }) => connect.reactToPost(postId, reaction),
          `/api/connect/posts/${encodeURIComponent(postId)}/reactions`,
          "PUT",
          { reaction },
        ),
  listConnectBlocks: async (): Promise<ConnectBlock[]> =>
    CONNECT_API_LIVE
      ? (await liveJson<{ data: ConnectBlock[] }>("/api/connect/blocks")).data
      : run<ConnectBlock[]>(({ connect }) => connect.listBlocks(), "/api/connect/blocks"),
  blockConnectUser: async (userId: string): Promise<{ blocked: boolean; userId: string }> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: { blocked: boolean; userId: string } }>(
            `/api/connect/blocks/${encodeURIComponent(userId)}`,
            "POST",
            {},
          )
        ).data
      : run(
          ({ connect }) => connect.blockUser(userId),
          `/api/connect/blocks/${encodeURIComponent(userId)}`,
          "POST",
          {},
        ),
  unblockConnectUser: async (userId: string): Promise<{ blocked: boolean; userId: string }> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: { blocked: boolean; userId: string } }>(
            `/api/connect/blocks/${encodeURIComponent(userId)}`,
            "DELETE",
          )
        ).data
      : run(
          ({ connect }) => connect.unblockUser(userId),
          `/api/connect/blocks/${encodeURIComponent(userId)}`,
          "DELETE",
        ),
  createConnectReport: async (
    input: CreateConnectReportRequest,
  ): Promise<{ id: string; status: string }> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: { id: string; status: string } }>(
            "/api/connect/reports",
            "POST",
            input,
          )
        ).data
      : run(({ connect }) => connect.createReport(input), "/api/connect/reports", "POST", input),
  getConnectLeaderboards: async (params: {
    scope: "students" | "universities";
    period: "weekly" | "all_time";
    unitId?: string;
  }): Promise<ConnectLeaderboardEntry[]> => {
    const q = new URLSearchParams({
      scope: params.scope,
      period: params.period,
      unitId: params.unitId ?? "all",
    }).toString();
    return CONNECT_API_LIVE
      ? (await liveJson<{ data: ConnectLeaderboardEntry[] }>(`/api/connect/leaderboards?${q}`))
          .data
      : run<ConnectLeaderboardEntry[]>(
          ({ connect }) => connect.getLeaderboards(params.scope, params.period),
          `/api/connect/leaderboards?${q}`,
        );
  },
  listConnectChallenges: async (): Promise<ConnectChallenge[]> =>
    CONNECT_API_LIVE
      ? (await liveJson<{ data: ConnectChallenge[] }>("/api/connect/challenges")).data
      : run<ConnectChallenge[]>(({ connect }) => connect.listChallenges(), "/api/connect/challenges"),
  getConnectChallenge: async (id: string): Promise<ConnectChallenge> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: ConnectChallenge }>(
            `/api/connect/challenges/${encodeURIComponent(id)}`,
          )
        ).data
      : run<ConnectChallenge>(
          ({ connect }) => connect.getChallengeDetail(id),
          `/api/connect/challenges/${encodeURIComponent(id)}`,
        ),
  submitConnectChallengeEntry: async (
    id: string,
    answerText: string,
  ): Promise<{ entry: ConnectChallengeEntry; pointsAwarded: number }> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: { entry: ConnectChallengeEntry; pointsAwarded: number } }>(
            `/api/connect/challenges/${encodeURIComponent(id)}/entries`,
            "POST",
            { answerText },
          )
        ).data
      : run(
          ({ connect }) => connect.submitChallengeEntry(id, answerText),
          `/api/connect/challenges/${encodeURIComponent(id)}/entries`,
          "POST",
          { answerText },
        ),
  voteConnectChallengeEntry: async (
    challengeId: string,
    entryId: string,
  ): Promise<{ entryId: string; voted: boolean; voteCount: number }> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: { entryId: string; voted: boolean; voteCount: number } }>(
            `/api/connect/challenges/${encodeURIComponent(challengeId)}/entries/${encodeURIComponent(entryId)}/vote`,
            "PUT",
            {},
          )
        ).data
      : run(
          ({ connect }) => connect.voteChallengeEntry(challengeId, entryId),
          `/api/connect/challenges/${encodeURIComponent(challengeId)}/entries/${encodeURIComponent(entryId)}/vote`,
          "PUT",
          {},
        ),
  listConnectPeerReviews: async (): Promise<ConnectPeerReviewItem[]> =>
    CONNECT_API_LIVE
      ? (await liveJson<{ data: ConnectPeerReviewItem[] }>("/api/connect/peer-reviews")).data
      : run<ConnectPeerReviewItem[]>(
          ({ connect }) => connect.listPeerReviews(),
          "/api/connect/peer-reviews",
        ),
  createConnectPeerReview: async (input: {
    unitId: string;
    questionText: string;
    answerText: string;
  }): Promise<ConnectPeerReviewItem> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: ConnectPeerReviewItem }>(
            "/api/connect/peer-reviews",
            "POST",
            input,
          )
        ).data
      : run(
          ({ connect }) => connect.createPeerReview(input),
          "/api/connect/peer-reviews",
          "POST",
          input,
        ),
  claimConnectPeerReview: async (id: string): Promise<ConnectPeerReviewItem> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: ConnectPeerReviewItem }>(
            `/api/connect/peer-reviews/${encodeURIComponent(id)}/claim`,
            "POST",
            {},
          )
        ).data
      : run(
          ({ connect }) => connect.claimPeerReview(id),
          `/api/connect/peer-reviews/${encodeURIComponent(id)}/claim`,
          "POST",
          {},
        ),
  submitConnectPeerReview: async (
    id: string,
    input: { peerFeedback: string; peerScore: number },
  ): Promise<ConnectPeerReviewItem> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: ConnectPeerReviewItem }>(
            `/api/connect/peer-reviews/${encodeURIComponent(id)}/submit`,
            "POST",
            input,
          )
        ).data
      : run(
          ({ connect }) => connect.submitPeerReview(id, input),
          `/api/connect/peer-reviews/${encodeURIComponent(id)}/submit`,
          "POST",
          input,
        ),
  getConnectMatchmakingStatus: async (): Promise<ConnectMatchmakingStatus> =>
    CONNECT_API_LIVE
      ? (await liveJson<{ data: ConnectMatchmakingStatus }>("/api/connect/matchmaking/status")).data
      : run<ConnectMatchmakingStatus>(
          ({ connect }) => connect.getMatchmakingStatus(),
          "/api/connect/matchmaking/status",
        ),
  joinConnectMatchmaking: async (input: {
    unitId: string;
    preferredSide: "appellant" | "respondent" | "any";
  }): Promise<ConnectMatchmakingStatus> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: ConnectMatchmakingStatus }>(
            "/api/connect/matchmaking/join",
            "POST",
            input,
          )
        ).data
      : run(
          ({ connect }) => connect.joinMatchmaking(input),
          "/api/connect/matchmaking/join",
          "POST",
          input,
        ),
  leaveConnectMatchmaking: async (): Promise<ConnectMatchmakingStatus> =>
    CONNECT_API_LIVE
      ? (
          await liveJson<{ data: ConnectMatchmakingStatus }>(
            "/api/connect/matchmaking/leave",
            "DELETE",
          )
        ).data
      : run(
          ({ connect }) => connect.leaveMatchmaking(),
          "/api/connect/matchmaking/leave",
          "DELETE",
        ),
  adminListConnectReports: async (): Promise<ConnectAdminReport[]> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: ConnectAdminReport[] }>("/api/admin/connect/reports")).data
      : run<ConnectAdminReport[]>(
          ({ connect }) => connect.adminListReports(),
          "/api/admin/connect/reports",
        ),
  adminReviewConnectReport: async (
    id: string,
    input: { status: "in_review" | "resolved" | "dismissed"; reviewerNote?: string; actionTaken?: string },
  ): Promise<ConnectAdminReport> =>
    ADMIN_API_LIVE
      ? (
          await liveJson<{ data: ConnectAdminReport }>(
            `/api/admin/connect/reports/${encodeURIComponent(id)}`,
            "PATCH",
            input,
          )
        ).data
      : run(
          ({ connect }) => connect.adminReviewReport(id, input),
          `/api/admin/connect/reports/${encodeURIComponent(id)}`,
          "PATCH",
          input,
        ),
  adminListConnectRooms: async (): Promise<ConnectRoom[]> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: ConnectRoom[] }>("/api/admin/connect/rooms")).data
      : run<ConnectRoom[]>(({ connect }) => connect.listRooms("all"), "/api/admin/connect/rooms"),
  adminCreateConnectRoom: async (input: {
    name: string;
    description: string;
    roomType: ConnectRoomType;
    unitId?: string;
    region?: string;
  }): Promise<ConnectRoom> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: ConnectRoom }>("/api/admin/connect/rooms", "POST", input)).data
      : run(
          ({ connect }) => connect.adminCreateRoom(input),
          "/api/admin/connect/rooms",
          "POST",
          input,
        ),
  adminUpdateConnectRoom: async (
    roomId: string,
    patch: { isArchived?: boolean },
  ): Promise<ConnectRoom> =>
    ADMIN_API_LIVE
      ? (
          await liveJson<{ data: ConnectRoom }>(
            `/api/admin/connect/rooms/${encodeURIComponent(roomId)}`,
            "PATCH",
            patch,
          )
        ).data
      : run(
          ({ connect }) => connect.adminUpdateRoom(roomId, patch),
          `/api/admin/connect/rooms/${encodeURIComponent(roomId)}`,
          "PATCH",
          patch,
        ),
  adminListConnectChallenges: async (): Promise<ConnectChallenge[]> =>
    ADMIN_API_LIVE
      ? (await liveJson<{ data: ConnectChallenge[] }>("/api/admin/connect/challenges")).data
      : run<ConnectChallenge[]>(
          ({ connect }) => connect.listChallenges(),
          "/api/admin/connect/challenges",
        ),
  adminCreateConnectChallenge: async (input: {
    briefId: string;
    title: string;
    prompt: string;
    startsAt: string;
    endsAt: string;
  }): Promise<ConnectChallenge> =>
    ADMIN_API_LIVE
      ? (
          await liveJson<{ data: ConnectChallenge }>(
            "/api/admin/connect/challenges",
            "POST",
            input,
          )
        ).data
      : run(
          ({ connect }) => connect.adminCreateChallenge(input),
          "/api/admin/connect/challenges",
          "POST",
          input,
        ),
  adminUpdateConnectChallenge: async (
    id: string,
    patch: { cancelled?: boolean; featuredEntryId?: string },
  ): Promise<ConnectChallenge> =>
    ADMIN_API_LIVE
      ? (
          await liveJson<{ data: ConnectChallenge }>(
            `/api/admin/connect/challenges/${encodeURIComponent(id)}`,
            "PATCH",
            patch,
          )
        ).data
      : run(
          ({ connect }) => connect.adminUpdateChallenge(id, patch),
          `/api/admin/connect/challenges/${encodeURIComponent(id)}`,
          "PATCH",
          patch,
        ),
  adminSetConnectModerator: async (
    userId: string,
    isModerator: boolean,
  ): Promise<ConnectProfile> =>
    liveJson<{ data: ConnectProfile }>(
      `/api/admin/connect/moderators/${encodeURIComponent(userId)}`,
      "PATCH",
      { isModerator },
    ).then((r) => r.data),
};
