import { mockApi } from "@/mocks/legalData";
import * as study from "@/mocks/studyData";
import * as lec from "@/mocks/lecturerData";
import type {
  AskTutorRequest,
  AskTutorResponse,
  CaseBrief,
  ChatSession,
  CorpusDocument,
  DocumentMetadataRequest,
  FlagAnswerRequest,
  FlaggedItem,
  LegalUnit,
  LoginRequest,
  RegisterRequest,
  ReviewFlagRequest,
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
  SyncLogEntry,
  UpdateProfileRequest,
  UsageCostMetrics,
} from "@/types/api";
export const USE_MOCK_API = import.meta.env["VITE_USE_MOCK_API"] !== "false";
/** Auth alone can call the Express service while the rest of the app stays on demo data. */
export const AUTH_API_LIVE = import.meta.env["VITE_AUTH_API_MODE"] === "live";
const BASE_URL =
  (import.meta.env["VITE_API_BASE_URL"] as string | undefined)?.replace(/\/$/, "") ?? "";
async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  if (!BASE_URL)
    throw new Error(
      "The external service is not connected. Set VITE_API_BASE_URL or enable the demo.",
    );
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    let message = "The service could not complete your request. Please try again.";
    try {
      const payload: unknown = await response.json();
      if (
        payload &&
        typeof payload === "object" &&
        "message" in payload &&
        typeof payload.message === "string"
      )
        message = payload.message;
    } catch {}
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
async function run<T>(mock: () => T, path: string, method = "GET", body?: unknown): Promise<T> {
  if (!USE_MOCK_API) return request<T>(path, method, body);
  await new Promise((resolve) => setTimeout(resolve, 300 + Math.random() * 400));
  return mock();
}
/** Error body shape from the Express service. */
async function readError(response: Response): Promise<Error> {
  let message = "The service could not complete your request. Please try again.";
  try {
    const payload: unknown = await response.json();
    if (
      payload &&
      typeof payload === "object" &&
      "message" in payload &&
      typeof (payload as { message?: unknown }).message === "string"
    ) {
      message = (payload as { message: string }).message;
    }
  } catch {
    /* keep the generic message */
  }
  return new Error(message);
}

/**
 * Fetch against the Express service. Unsafe methods first read the CSRF cookie/token pair and
 * echo the token in a header, which the backend requires on POST/PATCH/DELETE.
 */
async function liveFetch(path: string, method = "GET", body?: unknown): Promise<Response> {
  if (!BASE_URL)
    throw new Error(
      "The external service is not connected. Set VITE_API_BASE_URL or enable the demo.",
    );
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (method !== "GET") {
    const issued = await fetch(`${BASE_URL}/api/auth/csrf`, { credentials: "include" });
    if (!issued.ok) throw new Error("Could not start a secure request. Please try again.");
    const payload = (await issued.json()) as { csrfToken?: string };
    if (!payload.csrfToken) throw new Error("Could not start a secure request. Please try again.");
    headers["X-CSRF-Token"] = payload.csrfToken;
  }
  return fetch(`${BASE_URL}${path}`, {
    method,
    credentials: "include",
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function liveJson<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await liveFetch(path, method, body);
  if (!response.ok) throw await readError(response);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

/** Backend user DTO → the profile shape the screens already use. */
function toUserProfile(user: Record<string, unknown>): UserProfile {
  const studyLevel = user.studyLevel as StudyLevel | null;
  return {
    id: String(user.id),
    fullName: String(user.fullName),
    email: String(user.email),
    role: String(user.role).toLowerCase() as UserRole,
    studyLevel: studyLevel ?? "LLB_1",
    language: String(user.language ?? "EN").toLowerCase() === "sw" ? "sw" : "en",
    lowDataMode: Boolean(user.lowDataMode),
    subscriptionTier: String(user.subscriptionTier ?? "FREE").toLowerCase() as UserProfile["subscriptionTier"],
  };
}

export const api = {
  me: async (): Promise<UserProfile | null> => {
    if (!AUTH_API_LIVE) return run<UserProfile | null>(() => mockApi.me(), "/api/auth/me");
    if (!BASE_URL) return null;
    const response = await fetch(`${BASE_URL}/api/auth/me`, { credentials: "include" });
    if (response.status === 401) return null;
    if (!response.ok) throw await readError(response);
    const payload = (await response.json()) as { user: Record<string, unknown> };
    return toUserProfile(payload.user);
  },
  register: async (data: RegisterRequest): Promise<UserProfile> => {
    if (!AUTH_API_LIVE)
      return run<UserProfile>(() => mockApi.register(data), "/api/auth/register", "POST", data);
    // The Express service validates strictly: send only the fields it accepts.
    const payload = await liveJson<{ user: Record<string, unknown> }>(
      "/api/auth/register",
      "POST",
      {
        fullName: data.fullName,
        email: data.email,
        password: data.password,
        studyLevel: data.studyLevel,
      },
    );
    return toUserProfile(payload.user);
  },
  login: async (data: LoginRequest): Promise<UserProfile> => {
    if (!AUTH_API_LIVE)
      return run<UserProfile>(
        () => mockApi.login(data.email, data.password),
        "/api/auth/login",
        "POST",
        data,
      );
    const payload = await liveJson<{ user: Record<string, unknown> }>("/api/auth/login", "POST", {
      email: data.email,
      password: data.password,
    });
    return toUserProfile(payload.user);
  },
  demoLogin: (role: UserRole) => {
    if (AUTH_API_LIVE || !USE_MOCK_API)
      return Promise.reject(new Error("Demo accounts are disabled."));
    return run<UserProfile>(() => mockApi.login("", "", role), "/api/auth/login");
  },
  switchDemoRole: (role: UserRole) => {
    if (AUTH_API_LIVE || !USE_MOCK_API)
      return Promise.reject(new Error("Demo role switching is disabled."));
    return run<UserProfile>(() => mockApi.switchRole(role), "/api/auth/me");
  },
  logout: async () => {
    if (!AUTH_API_LIVE) return run<void>(() => mockApi.logout(), "/api/auth/logout", "POST");
    await liveJson<{ ok: boolean }>("/api/auth/logout", "POST");
  },
  forgotPassword: async (email: string): Promise<{ message: string }> => {
    if (!AUTH_API_LIVE)
      return run<{ message: string }>(
        () => mockApi.forgotPassword(),
        "/api/auth/forgot-password",
        "POST",
        { email },
      );
    await liveJson<{ delivered: boolean }>("/api/auth/forgot-password", "POST", { email });
    return { message: "If an account exists for that email, a reset link has been sent." };
  },
  getUnits: () => run<LegalUnit[]>(() => mockApi.getUnits(), "/api/units"),
  getChats: () => run<ChatSession[]>(() => mockApi.getChats(), "/api/chats"),
  getChat: (id: string) =>
    run<ChatSession>(() => mockApi.getChat(id), `/api/chats/${encodeURIComponent(id)}`),
  deleteChat: (id: string) =>
    run<void>(() => mockApi.deleteChat(id), `/api/chats/${encodeURIComponent(id)}`, "DELETE"),
  askTutor: (data: AskTutorRequest) =>
    run<AskTutorResponse>(() => mockApi.askTutor(data), "/api/chat/ask", "POST", data),
  flagAnswer: (data: FlagAnswerRequest) =>
    run<FlaggedItem>(
      () => mockApi.flagAnswer(data),
      `/api/chats/${encodeURIComponent(data.messageId)}/flag`,
      "POST",
      data,
    ),
  getBriefs: () => run<CaseBrief[]>(() => mockApi.getBriefs(), "/api/briefs"),
  getBrief: (id: string) =>
    run<CaseBrief>(() => mockApi.getBrief(id), `/api/briefs/${encodeURIComponent(id)}`),
  getDocuments: () => run<CorpusDocument[]>(() => mockApi.getDocuments(), "/api/admin/documents"),
  addDocument: (data: DocumentMetadataRequest) =>
    run<CorpusDocument>(() => mockApi.addDocument(data), "/api/admin/documents", "POST", data),
  updateDocument: (id: string, patch: UpdateDocumentRequest) =>
    run<CorpusDocument>(() => mockApi.updateDocument(id, patch), `/api/admin/documents/${encodeURIComponent(id)}`, "PATCH", patch),
  getFlags: () => run<FlaggedItem[]>(() => mockApi.getFlags(), "/api/admin/flags"),
  reviewFlag: (id: string, data: ReviewFlagRequest) =>
    run<FlaggedItem>(
      () => mockApi.reviewFlag(id, data),
      `/api/admin/flags/${encodeURIComponent(id)}`,
      "PATCH",
      data,
    ),
  updateProfile: async (data: UpdateProfileRequest): Promise<UserProfile> => {
    if (!AUTH_API_LIVE)
      return run<UserProfile>(() => mockApi.updateProfile(data), "/api/me", "PATCH", data);
    // `institution` has no column in Phase 3 and would be rejected by the strict schema.
    const patch: Record<string, unknown> = {};
    if (data.fullName !== undefined) patch.fullName = data.fullName;
    if (data.studyLevel !== undefined) patch.studyLevel = data.studyLevel;
    if (data.language !== undefined) patch.language = data.language.toUpperCase();
    if (data.lowDataMode !== undefined) patch.lowDataMode = data.lowDataMode;
    const payload = await liveJson<{ user: Record<string, unknown> }>("/api/me", "PATCH", patch);
    return toUserProfile(payload.user);
  },
  // Case briefs, citation graph, saved library and offline packs
  getCitationGraph: (id: string) =>
    run<CitationGraphData>(
      () => study.getCitationGraph(id),
      `/api/graph/${encodeURIComponent(id)}`,
    ),
  markBriefStudied: (id: string) =>
    run<void>(() => study.markStudied(id), `/api/briefs/${encodeURIComponent(id)}/studied`, "POST"),
  getSavedLibrary: () => run<SavedLibrary>(() => study.getSavedLibrary(), "/api/library"),
  toggleBookmark: (sourceId: string) =>
    run<string[]>(
      () => study.toggleBookmark(sourceId),
      `/api/library/bookmarks/${encodeURIComponent(sourceId)}`,
      "PUT",
    ),
  toggleOfflineSource: (sourceId: string) =>
    run<string[]>(
      () => study.toggleOfflineSource(sourceId),
      `/api/library/offline/${encodeURIComponent(sourceId)}`,
      "PUT",
    ),
  addNote: (targetId: string, body: string) =>
    run<SavedNote>(() => study.addNote(targetId, body), "/api/library/notes", "POST", {
      targetId,
      body,
    }),
  deleteNote: (id: string) =>
    run<void>(() => study.deleteNote(id), `/api/library/notes/${encodeURIComponent(id)}`, "DELETE"),
  downloadOfflinePack: (unitId: string) =>
    run<OfflinePack>(
      () => study.downloadOfflinePack(unitId),
      `/api/units/${encodeURIComponent(unitId)}/offline-pack`,
      "POST",
    ),
  removeOfflinePack: (unitId: string) =>
    run<void>(
      () => study.removeOfflinePack(unitId),
      `/api/units/${encodeURIComponent(unitId)}/offline-pack`,
      "DELETE",
    ),
  // Practice lab
  getQuiz: (unitId: string) =>
    run<QuizQuestion[]>(() => study.getQuiz(unitId), `/api/quizzes?unit=${encodeURIComponent(unitId)}`),
  submitQuiz: (data: QuizSubmissionRequest) =>
    run<QuizSubmissionResult>(() => study.submitQuiz(data), "/api/quizzes/submit", "POST", data),
  getPastPapers: () => run<PastPaperQuestion[]>(() => study.getPastPapers(), "/api/past-papers"),
  reviewIrac: (data: IracReviewRequest) =>
    run<IracReviewResponse>(() => study.reviewIrac(data), "/api/irac/review", "POST", data),
  addGroupCard: (groupId: string, front: string, back: string) =>
    run<StudyGroup>(() => study.addGroupCard(groupId, front, back), `/api/groups/${encodeURIComponent(groupId)}/deck`, "POST", { front, back }),
  reviewGroupCard: (groupId: string, cardId: string, correct: boolean) =>
    run<StudyGroup>(() => study.reviewGroupCard(groupId, cardId, correct), `/api/groups/${encodeURIComponent(groupId)}/deck/${encodeURIComponent(cardId)}/review`, "POST", { correct }),
  startGroupMoot: (groupId: string, problemId: string) =>
    run<StudyGroup>(() => study.startGroupMoot(groupId, problemId), `/api/groups/${encodeURIComponent(groupId)}/moots`, "POST", { problemId }),
  setGroupMootSeat: (groupId: string, mootId: string, seat: GroupMootSeat, memberId: string) =>
    run<StudyGroup>(() => study.setGroupMootSeat(groupId, mootId, seat, memberId), `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/seats`, "PUT", { seat, memberId }),
  beginGroupMoot: (groupId: string, mootId: string) =>
    run<StudyGroup>(() => study.beginGroupMoot(groupId, mootId), `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/begin`, "POST"),
  submitGroupMootTurn: (groupId: string, mootId: string, text: string, demoDraft = false) =>
    run<StudyGroup>(() => study.submitGroupMootTurn(groupId, mootId, text, demoDraft), `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/turns`, "POST", { text, demoDraft }),
  submitGroupMootVerdict: (groupId: string, mootId: string, appellantScore: number, respondentScore: number, comment: string, demoDraft = false) =>
    run<StudyGroup>(() => study.submitGroupMootVerdict(groupId, mootId, appellantScore, respondentScore, comment, demoDraft), `/api/groups/${encodeURIComponent(groupId)}/moots/${encodeURIComponent(mootId)}/verdict`, "POST", { appellantScore, respondentScore, comment, demoDraft }),
  // Moot court
  getMootProblems: () => run<MootProblem[]>(() => study.getMootProblems(), "/api/moot/problems"),
  getMootSessions: () => run<MootSession[]>(() => study.getMootSessions(), "/api/moot/sessions"),
  startMoot: (problemId: string, side: MootSide) =>
    run<MootSession>(() => study.startMoot(problemId, side), "/api/moot/sessions", "POST", { problemId, side }),
  submitMootRound: (data: MootSubmitRequest) =>
    run<MootSession>(() => study.submitMootRound(data), `/api/moot/sessions/${encodeURIComponent(data.sessionId)}/rounds`, "POST", data),
  deleteMootSession: (id: string) =>
    run<void>(() => study.deleteMootSession(id), `/api/moot/sessions/${encodeURIComponent(id)}`, "DELETE"),
  // Revision
  getFlashcards: () => run<FlashcardItem[]>(() => study.getFlashcards(), "/api/flashcards"),
  rateFlashcard: (id: string, rating: FlashcardRating) =>
    run<FlashcardItem>(
      () => study.rateFlashcard(id, rating),
      `/api/flashcards/${encodeURIComponent(id)}/rate`,
      "POST",
      { rating },
    ),
  createFlashcard: (data: CreateFlashcardRequest) =>
    run<FlashcardItem>(() => study.createFlashcard(data), "/api/flashcards", "POST", data),
  flashcardsFromAnswer: (messageId: string) =>
    run<{ created: number }>(
      () => study.createFlashcardsFromMessage(messageId),
      "/api/flashcards/from-answer",
      "POST",
      { messageId },
    ),
  flashcardsFromBrief: (briefId: string) =>
    run<{ created: number }>(
      () => study.createFlashcardsFromBrief(briefId),
      "/api/flashcards/from-brief",
      "POST",
      { briefId },
    ),
  getProgress: () =>
    run<RevisionProgressSummary>(() => study.getProgress(), "/api/revision/progress"),
  // Study groups
  getGroups: () => run<StudyGroup[]>(() => study.getGroups(), "/api/groups"),
  createGroup: (name: string, unitId: string) =>
    run<StudyGroup>(() => study.createGroup(name, unitId), "/api/groups", "POST", { name, unitId }),
  joinGroup: (code: string) =>
    run<StudyGroup>(() => study.joinGroup(code), "/api/groups/join", "POST", { code }),
  toggleGroupReading: (groupId: string, itemId: string) =>
    run<StudyGroup>(
      () => study.toggleGroupReading(groupId, itemId),
      `/api/groups/${encodeURIComponent(groupId)}/reading/${encodeURIComponent(itemId)}`,
      "PUT",
    ),
  addGroupReading: (groupId: string, title: string) =>
    run<StudyGroup>(
      () => study.addGroupReading(groupId, title),
      `/api/groups/${encodeURIComponent(groupId)}/reading`,
      "POST",
      { title },
    ),
  addGroupNote: (groupId: string, text: string, briefId?: string) =>
    run<StudyGroup>(
      () => study.addGroupNote(groupId, text, briefId),
      `/api/groups/${encodeURIComponent(groupId)}/notes`,
      "POST",
      { text, briefId },
    ),
  postGroupMessage: (groupId: string, text: string, sourceId?: string) =>
    run<StudyGroup>(
      () => study.postGroupMessage(groupId, text, sourceId),
      `/api/groups/${encodeURIComponent(groupId)}/messages`,
      "POST",
      { text, sourceId },
    ),
  // Lecturer portal v2 (classes, assignments, exams, marking, insights, review, announcements)
  getLecturerOverview: () => run<LecturerOverview>(() => lec.getLecturerOverview(), "/api/lecturer/overview"),
  getClasses: () => run<LecturerClass[]>(() => lec.getClasses(), "/api/lecturer/classes"),
  createClass: (d: CreateClassRequest) => run<LecturerClass>(() => lec.createClass(d), "/api/lecturer/classes", "POST", d),
  updateClass: (id: string, d: { archived?: boolean; rotateCode?: boolean; name?: string }) =>
    run<LecturerClass>(() => lec.updateClass(id, d), `/api/lecturer/classes/${encodeURIComponent(id)}`, "PATCH", d),
  setStudent: (classId: string, studentId: string, action: "mute" | "unmute" | "remove") =>
    run<LecturerClass>(() => lec.setStudent(classId, studentId, action), `/api/lecturer/classes/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}`, "POST", { action }),
  getLecturerAssignments: () => run<LecturerAssignment[]>(() => lec.getLecturerAssignments(), "/api/lecturer/v2/assignments"),
  saveLecturerAssignment: (d: SaveLecturerAssignmentRequest) =>
    run<LecturerAssignment>(() => lec.saveLecturerAssignment(d), "/api/lecturer/v2/assignments", d.id ? "PUT" : "POST", d),
  deleteLecturerAssignment: (id: string) => run<void>(() => lec.deleteLecturerAssignment(id), `/api/lecturer/v2/assignments/${encodeURIComponent(id)}`, "DELETE"),
  duplicateLecturerAssignment: (id: string) =>
    run<LecturerAssignment>(() => lec.duplicateLecturerAssignment(id), `/api/lecturer/v2/assignments/${encodeURIComponent(id)}/duplicate`, "POST"),
  nudgeAssignment: (id: string) =>
    run<{ notified: number }>(() => lec.nudgeAssignment(id), `/api/lecturer/v2/assignments/${encodeURIComponent(id)}/nudge`, "POST"),
  getExams: () => run<LecturerExam[]>(() => lec.getExams(), "/api/lecturer/exams"),
  saveExam: (d: SaveExamRequest) => run<LecturerExam>(() => lec.saveExam(d), "/api/lecturer/exams", d.id ? "PUT" : "POST", d),
  releaseExam: (id: string) => run<LecturerExam>(() => lec.releaseExam(id), `/api/lecturer/exams/${encodeURIComponent(id)}/release`, "POST"),
  deleteExam: (id: string) => run<void>(() => lec.deleteExam(id), `/api/lecturer/exams/${encodeURIComponent(id)}`, "DELETE"),
  getSubmissions: () => run<MarkingSubmission[]>(() => lec.getSubmissions(), "/api/lecturer/submissions"),
  markSubmission: (id: string, d: MarkSubmissionRequest) =>
    run<MarkingSubmission>(() => lec.markSubmission(id, d), `/api/lecturer/submissions/${encodeURIComponent(id)}/mark`, "POST", d),
  exportMarksCsv: (classId: string) => run<string>(() => lec.exportMarksCsv(classId), `/api/lecturer/submissions/export?classId=${encodeURIComponent(classId)}`),
  getClassInsights: (classId: string, rangeDays: number) =>
    run<ClassInsights>(() => lec.getClassInsights(classId, rangeDays), `/api/lecturer/insights?classId=${encodeURIComponent(classId)}&days=${rangeDays}`),
  getBriefReviews: () => run<BriefReview[]>(() => lec.getBriefReviews(), "/api/lecturer/brief-reviews"),
  reviewBrief: (briefId: string, d: ReviewBriefRequest) =>
    run<BriefReview>(() => lec.reviewBrief(briefId, d), `/api/lecturer/brief-reviews/${encodeURIComponent(briefId)}`, "POST", d),
  getMaterials: () => run<LecturerMaterial[]>(() => lec.getMaterials(), "/api/lecturer/materials"),
  addMaterial: (classId: string, title: string) => run<LecturerMaterial>(() => lec.addMaterial(classId, title), "/api/lecturer/materials", "POST", { classId, title }),
  sendMaterialToAdmin: (id: string) =>
    run<LecturerMaterial>(() => lec.sendMaterialToAdmin(id), `/api/lecturer/materials/${encodeURIComponent(id)}/submit`, "POST"),
  getAnnouncements: () => run<Announcement[]>(() => lec.getAnnouncements(), "/api/lecturer/announcements"),
  createAnnouncement: (d: CreateAnnouncementRequest) => run<Announcement>(() => lec.createAnnouncement(d), "/api/lecturer/announcements", "POST", d),
  deleteAnnouncement: (id: string) => run<void>(() => lec.deleteAnnouncement(id), `/api/lecturer/announcements/${encodeURIComponent(id)}`, "DELETE"),
  getLecturerSettings: () => run<LecturerSettings>(() => lec.getLecturerSettings(), "/api/lecturer/settings"),
  saveLecturerSettings: (d: LecturerSettings) => run<LecturerSettings>(() => lec.saveLecturerSettings(d), "/api/lecturer/settings", "PUT", d),
  // Lecturer portal
  getAssignments: () =>
    run<GroupAssignment[]>(() => study.getAssignments(), "/api/lecturer/assignments"),
  createAssignment: (data: CreateAssignmentRequest) =>
    run<GroupAssignment>(
      () => study.createAssignment(data),
      "/api/lecturer/assignments",
      "POST",
      data,
    ),
  getAnalytics: () =>
    run<LecturerAnalytics>(() => study.getAnalytics(), "/api/lecturer/analytics"),
  endorseBrief: (id: string, endorsed: boolean) =>
    run<unknown>(
      () => study.endorseBrief(id, endorsed),
      `/api/lecturer/briefs/${encodeURIComponent(id)}/endorsement`,
      "PUT",
      { endorsed },
    ),
  // Billing (M-Pesa STK push, simulated in demo mode)
  initiateStk: (data: MpesaCheckoutRequest) =>
    run<MpesaPaymentStatus>(() => study.initiateStk(data), "/api/billing/mpesa/stk", "POST", data),
  getStkStatus: (checkoutId: string) =>
    run<MpesaPaymentStatus>(
      () => study.getStkStatus(checkoutId),
      `/api/billing/mpesa/stk/${encodeURIComponent(checkoutId)}`,
    ),
  // Admin
  getSyncLog: () => run<SyncLogEntry[]>(() => study.getSyncLog(), "/api/admin/sync-log"),
  getEval: () => run<EvalRun>(() => study.getEval(), "/api/admin/eval"),
  runEval: () => run<EvalRun>(() => study.runEval(), "/api/admin/eval/run", "POST"),
  getUsers: () => run<AdminUser[]>(() => study.getUsers(), "/api/admin/users"),
  updateUser: (id: string, patch: { role?: UserRole; status?: AdminUser["status"] }) =>
    run<AdminUser>(
      () => study.updateAdminUser(id, patch),
      `/api/admin/users/${encodeURIComponent(id)}`,
      "PATCH",
      patch,
    ),
  getEvalHistory: () => run<EvalHistoryPoint[]>(() => study.getEvalHistory(), "/api/admin/eval/history"),
  inviteUser: (data: InviteUserRequest) => run<AdminUser>(() => study.inviteUser(data), "/api/admin/users", "POST", data),
  getUsageSettings: () => run<UsageSettings>(() => study.getUsageSettings(), "/api/admin/usage/settings"),
  updateUsageSettings: (patch: Partial<UsageSettings>) =>
    run<UsageSettings>(() => study.updateUsageSettings(patch), "/api/admin/usage/settings", "PATCH", patch),
  getInstitutions: () => run<Institution[]>(() => study.getInstitutions(), "/api/admin/institutions"),
  updateInstitution: (id: string, patch: Partial<Pick<Institution, "plan" | "status" | "seatLimit">>) =>
    run<Institution>(() => study.updateInstitution(id, patch), `/api/admin/institutions/${encodeURIComponent(id)}`, "PATCH", patch),
  getAuditLog: () => run<AuditEntry[]>(() => study.getAuditEntries(), "/api/admin/audit"),
  getUsage: () => run<UsageCostMetrics>(() => study.getUsage(), "/api/admin/usage"),
  // Kenya Data Protection Act 2019 controls
  exportStudyData: () => run<StudyDataExport>(() => study.exportStudyData(), "/api/me/export"),
  deleteAccount: () => run<void>(() => study.deleteAccount(), "/api/me", "DELETE"),
};
