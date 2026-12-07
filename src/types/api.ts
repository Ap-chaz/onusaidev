export type UserRole = "student" | "admin";
export type StudyLevel = "LLB_1" | "LLB_2" | "LLB_3" | "LLB_4" | "KSL_ATP";
export type TutorMode = "explain_simply" | "exam_answer" | "case_brief";
export type VerificationStatus = "verified" | "partial" | "not_found";

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  institution?: string;
  studyLevel: StudyLevel;
}

export interface LegalUnit {
  id: string;
  slug: string;
  name: string;
  code: string;
  description: string;
  documentCount: number;
}

export interface SourceCitation {
  id: string;
  index: number;
  title: string;
  type: "case" | "statute" | "constitution";
  citation: string;
  court?: string;
  year?: number;
  paragraphRef?: string;
  excerpt: string;
  sourceUrl: string;
  lastCheckedAt: string;
  verified: boolean;
}

export interface VerificationSummary {
  status: VerificationStatus;
  verifiedCount: number;
  unverifiedFilteredCount: number;
  note: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  contentMarkdown: string;
  mode?: TutorMode;
  unitId?: string;
  verification?: VerificationSummary;
  sources?: SourceCitation[];
  createdAt: string;
  flagged?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  unitId: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface AskTutorRequest {
  chatId?: string;
  unitId: string;
  mode: TutorMode;
  question: string;
}

export interface AskTutorResponse {
  chatId: string;
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
}

export interface FlagAnswerRequest {
  messageId: string;
  reason: "wrong_citation" | "incomplete_rule" | "misstated_holding" | "other";
  notes: string;
}

export interface CaseBrief {
  id: string;
  unitId: string;
  caseName: string;
  citation: string;
  court: string;
  year: number;
  facts: string;
  proceduralHistory: string;
  issues: string[];
  holding: string;
  ratioDecidendi: string;
  statutesAndCasesCited: string[];
  sourceUrl: string;
  lastCheckedAt: string;
}

export interface CorpusDocument {
  id: string;
  title: string;
  type: "case" | "statute" | "constitution";
  unitId: string;
  citation: string;
  courtOrBody: string;
  year: number;
  licenceNote: string;
  sourceUrl: string;
  chunkCount: number;
  lastCheckedAt: string;
  status: "indexed" | "pending_review";
}

export interface FlaggedItem {
  id: string;
  messageId: string;
  question: string;
  answerPreview: string;
  reason: string;
  studentNotes: string;
  status: "open" | "resolved";
  reviewerNote?: string;
  createdAt: string;
}

export interface RegisterRequest {
  fullName: string;
  email: string;
  password: string;
  institution?: string;
  studyLevel: StudyLevel;
}
export interface LoginRequest {
  email: string;
  password: string;
}
export type DocumentMetadataRequest = Omit<
  CorpusDocument,
  "id" | "chunkCount" | "lastCheckedAt" | "status"
>;
export interface ReviewFlagRequest {
  status: "open" | "resolved";
  reviewerNote: string;
}
