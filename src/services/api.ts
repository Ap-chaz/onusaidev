import { mockApi } from "@/mocks/legalData";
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
} from "@/types/api";
export const USE_MOCK_API = import.meta.env["VITE_USE_MOCK_API"] !== "false";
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
export const api = {
  me: () => run<UserProfile | null>(() => mockApi.me(), "/api/auth/me"),
  register: (data: RegisterRequest) =>
    run<UserProfile>(() => mockApi.register(data), "/api/auth/register", "POST", data),
  login: (data: LoginRequest) =>
    run<UserProfile>(
      () => mockApi.login(data.email, data.password),
      "/api/auth/login",
      "POST",
      data,
    ),
  demoLogin: (role: UserRole) => {
    if (!USE_MOCK_API) return Promise.reject(new Error("Demo accounts are disabled."));
    return run<UserProfile>(() => mockApi.login("", "", role), "/api/auth/login");
  },
  switchDemoRole: (role: UserRole) => {
    if (!USE_MOCK_API) return Promise.reject(new Error("Demo role switching is disabled."));
    return run<UserProfile>(() => mockApi.switchRole(role), "/api/auth/me");
  },
  logout: () => run<void>(() => mockApi.logout(), "/api/auth/logout", "POST"),
  forgotPassword: (email: string) =>
    run<{ message: string }>(() => mockApi.forgotPassword(), "/api/auth/forgot-password", "POST", {
      email,
    }),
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
  getFlags: () => run<FlaggedItem[]>(() => mockApi.getFlags(), "/api/admin/flags"),
  reviewFlag: (id: string, data: ReviewFlagRequest) =>
    run<FlaggedItem>(
      () => mockApi.reviewFlag(id, data),
      `/api/admin/flags/${encodeURIComponent(id)}`,
      "PATCH",
      data,
    ),
};
