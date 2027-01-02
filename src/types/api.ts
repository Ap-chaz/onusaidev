export type UserRole = "student" | "lecturer" | "admin";
export type StudyLevel = "LLB_1" | "LLB_2" | "LLB_3" | "LLB_4" | "KSL_ATP";
export type TutorMode = "explain_simply" | "exam_answer" | "case_brief" | "socratic" | "moot";
export type VerificationStatus = "verified" | "partial" | "not_found";
export type Language = "en" | "sw";
export type SubscriptionTier =
  | "free"
  | "topup_15"
  | "exam_pass"
  | "semester_pass"
  | "annual_pro"
  | "exam_crunch"
  | "semester_scholar"
  | "institutional";
export type TreatmentStatus = "followed" | "distinguished" | "overruled" | "good_law";

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  institution?: string;
  studyLevel: StudyLevel;
  language: Language;
  lowDataMode: boolean;
  subscriptionTier: SubscriptionTier;
  planTier?: SubscriptionTier;
  planExpiresAt?: string | null;
  dailyCreditsRemaining?: number;
  dailyCreditsLimit?: number | null;
  bonusCredits?: number;
  creditsResetAt?: string | null;
  freeCreditsEligible?: boolean;
  phoneNumber?: string | null;
  studyYear?: string | null;
  isVerifiedStudent?: boolean;
  studentIdProofUrl?: string | null;
  emailVerified?: boolean;
  mfaEnabled?: boolean;
  mfaPending?: boolean;
  mfaEnrolled?: boolean;
}
export interface UpdateProfileRequest {
  fullName?: string;
  institution?: string;
  studyLevel?: StudyLevel;
  language?: Language;
  lowDataMode?: boolean;
}

export interface SyllabusReading {
  id: string;
  label: string;
}
export interface SyllabusTopic {
  id: string;
  unitId: string;
  title: string;
  summary: string;
  readings: SyllabusReading[];
}
export interface LegalUnit {
  id: string;
  slug: string;
  name: string;
  code: string;
  level: "LLB" | "KSL";
  description: string;
  documentCount: number;
  topics: SyllabusTopic[];
}

export type AuthorityWeight =
  "binding_kenya" | "received_common_law" | "persuasive_comparative" | "doctrinal_theory";

export interface SourceCitation {
  id: string;
  index: number;
  title: string;
  shortLabel?: string;
  unitId?: string;
  type: "case" | "statute" | "constitution" | "theory" | "institution";
  citation: string;
  court?: string;
  jurisdiction?: string;
  authorityWeight?: AuthorityWeight | string;
  year?: number;
  paragraphRef?: string;
  excerpt: string;
  sourceUrl: string;
  lastCheckedAt: string;
  verified: boolean;
  reviewStatus?: "verified" | "pending_review";
  treatmentStatus?: TreatmentStatus;
  treatmentNote?: string;
  reviewedBy?: string;
  principle?: string;
  ratio?: string;
  section?: string;
}

export interface VerificationSummary {
  verificationStage: VerificationStatus;
  /** @deprecated Kept optional for legacy cached messages only */
  status?: VerificationStatus;
  citationsVerified?: boolean;
  hasPendingReviewSources?: boolean;
  reasoningCheck?: "passed" | "partial" | "not_run";
  verifiedCount: number;
  unverifiedFilteredCount: number;
  note: string;
  reviewStatus?: "reviewed" | "unreviewed" | "beta";
  betaNotice?: string;
  reviewedBy?: string;
  uncoveredIssues?: string[];
  /** Statements the claim-level check could not match to their cited source (marked in the text). */
  unsupportedClaims?: number;
  claimCheck?: { claimsChecked: number; weakClaims: number; judged: boolean };
}

/** Lecturer material shown beside an answer. Not verified law and never cited as authority. */
export interface CourseNote {
  id: string;
  title: string;
  lectureDate: string | null;
  page: number;
  text: string;
  uploaderRole?: "student" | "lecturer" | "admin";
  isStudentNote?: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  contentMarkdown: string;
  mode?: TutorMode;
  unitId?: string;
  language?: Language;
  topicId?: string;
  verification?: VerificationSummary;
  courseNotes?: CourseNote[];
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
  language?: Language;
  file?: File | null;
}

/** Live callbacks for a streamed answer. The final response replaces any streamed preview. */
export interface AskTutorStreamHandlers {
  onStatus?: (stage: string, detail?: string) => void;
  onDelta?: (text: string) => void;
  signal?: AbortSignal;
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
  jurisdiction?: string;
  authorityWeight?: AuthorityWeight | string;
  year: number;
  facts: string;
  proceduralHistory: string;
  issues: string[];
  holding: string;
  ratioDecidendi: string;
  statutesAndCasesCited: string[];
  sourceUrl: string;
  lastCheckedAt: string;
  treatmentStatus: TreatmentStatus;
  treatmentNote?: string;
  reviewedBy?: string;
  citedAuthorities: string[];
  citedBy: string[];
}

export type GraphRelation = "followed" | "distinguished" | "narrowed" | "overruled" | "relied_on";
export interface CitationGraphNode {
  id: string;
  label: string;
  citation: string;
  kind: "case" | "statute" | "constitution" | "theory" | "institution";
  court?: string;
  year?: number;
  treatmentStatus?: TreatmentStatus;
  summary: string;
  briefId?: string;
}
export interface CitationGraphLink {
  node: CitationGraphNode;
  relation: GraphRelation;
}
export interface CitationGraphData {
  center: CitationGraphNode;
  authorities: CitationGraphLink[];
  citedBy: CitationGraphLink[];
  allNodes: { id: string; label: string }[];
}

export interface OfflinePack {
  unitId: string;
  name: string;
  briefCount: number;
  sizeKb: number;
  savedAt: string;
}

export interface QuizOption {
  id: string;
  text: string;
}
export interface QuizQuestion {
  id: string;
  unitId: string;
  topic: string;
  type: "mcq" | "short";
  prompt: string;
  options?: QuizOption[];
  sourceId: string;
}
export interface QuizSubmissionRequest {
  questionId: string;
  optionId?: string;
  answerText?: string;
}
export interface QuizSubmissionResult {
  questionId: string;
  correct: boolean;
  feedback?: string;
  explanation: string;
  expected: string;
  source: SourceCitation;
}

export interface PastPaperQuestion {
  id: string;
  title: string;
  institution: string;
  year: number;
  unitId: string;
  level: "LLB" | "KSL";
  marks: number;
  question: string;
  hasCachedSolution?: boolean;
  cachedAt?: string | null;
}

export interface PastPaperSolveResponse {
  paperId: string;
  title: string;
  unitId: string;
  cached: boolean;
  locked: boolean;
  savedToCache?: boolean;
  creditsCharged: number;
  solution?: string;
  preview?: string;
  message?: string;
  cachedAt?: string | null;
  reasoningCheck?: string;
}
export interface IracReviewRequest {
  paperId?: string;
  questionText: string;
  answer: string;
  unitId: string;
}
export interface IracComponent {
  key: "issue" | "rule" | "application" | "conclusion";
  label: string;
  score: number;
  max: number;
  met: boolean;
  feedback: string;
}
export interface IracReviewResponse {
  attemptId?: string;
  band: string;
  score: number;
  outOf: number;
  components: IracComponent[];
  /** "ai" when the AI examiner contributed, "deterministic" for rule-based marking only. */
  marking?: "ai" | "deterministic";
  strengths?: string[];
  improvements?: string[];
  overall?: string;
  missedAuthorities: SourceCitation[];
  modelOutline: string[];
}
export interface IracAttempt {
  id: string;
  paperId?: string;
  unitId: string;
  questionText: string;
  answerText: string;
  band: string;
  score: number;
  outOf: number;
  review: IracReviewResponse;
  createdAt: string;
}

export type FlashcardRating = "again" | "hard" | "good" | "easy";
export interface FlashcardItem {
  id: string;
  unitId: string;
  front: string;
  back: { ratio: string; section?: string; citation: string };
  sourceId?: string;
  custom?: boolean;
  dueAt: string;
  intervalDays: number;
  /** SM-2 study state. Optional because offline snapshots and mocks may omit it. */
  state?: "new" | "learning" | "review";
  /** A new card held back by the daily new-card limit for its unit. */
  queued?: boolean;
  repetitions?: number;
  easeFactor?: number;
  /** Days until the next review for each rating (0 = again in this session). */
  next?: Record<FlashcardRating, number>;
}
export interface CreateFlashcardRequest {
  unitId: string;
  front: string;
  ratio: string;
  section?: string;
  citation: string;
}
export interface UnitMastery {
  unitId: string;
  name: string;
  mastery: number;
  weak: boolean;
  /** "not_started" until the student quizzes, reviews a card or studies a brief in this unit. */
  status?: "not_started" | "in_progress";
  signals?: {
    quizAccuracy: number | null;
    quizAttempts: number;
    cardsReviewed: number;
    cardsTotal: number;
    briefsStudied: number;
    briefsTotal: number;
  };
}
export interface RevisionProgressSummary {
  casesStudied: number;
  quizAccuracy: number;
  streakDays: number;
  dueFlashcards: number;
  units: UnitMastery[];
}
export interface SavedNote {
  id: string;
  targetId: string;
  targetLabel: string;
  body: string;
  createdAt: string;
}
export interface SavedLibrary {
  notes: SavedNote[];
  bookmarks: SourceCitation[];
  offlineSources: string[];
  offlineItems?: SourceCitation[];
  packs: OfflinePack[];
}

export interface StudyGroupMember {
  id: string;
  name: string;
  role: "owner" | "member";
}
export interface GroupReadingItem {
  id: string;
  title: string;
  doneBy: string[];
}
export interface GroupNote {
  id: string;
  author: string;
  briefId?: string;
  text: string;
}
export interface GroupMessage {
  id: string;
  author: string;
  text: string;
  sourceId?: string;
  createdAt: string;
}
export interface GroupCard {
  id: string;
  front: string;
  back: string;
  authorId: string;
  /** Member ids who got it right / missed it on their last review. */
  gotBy: string[];
  missedBy: string[];
}
export type GroupMootSeat = "appellant" | "respondent" | "bench";
export interface GroupMootTurn {
  n: number;
  side: "appellant" | "respondent";
  authorId: string;
  text: string;
  benchQuestion: string;
  demoDraft?: boolean;
}
export interface GroupMootVerdict {
  appellantScore: number;
  respondentScore: number;
  comment: string;
  winner: "appellant" | "respondent" | "draw";
  demoDraft?: boolean;
}
export interface GroupMoot {
  id: string;
  problemId: string;
  title: string;
  issue: string;
  seats: Partial<Record<GroupMootSeat, string>>;
  turns: GroupMootTurn[];
  totalTurns: number;
  status: "setup" | "active" | "judging" | "complete" | "closed";
  verdict?: GroupMootVerdict;
  createdAt?: string;
}
export interface StudyGroup {
  id: string;
  name: string;
  unitId: string;
  inviteCode: string;
  members: StudyGroupMember[];
  reading: GroupReadingItem[];
  sharedBriefIds: string[];
  notes: GroupNote[];
  messages: GroupMessage[];
  deck: GroupCard[];
  moots: GroupMoot[];
}
export interface GroupAssignment {
  id: string;
  className: string;
  unitId: string;
  title: string;
  caseIds: string[];
  pastPaperId?: string;
  dueDate: string;
  createdAt: string;
}
export interface CreateAssignmentRequest {
  className: string;
  unitId: string;
  title: string;
  caseIds: string[];
  pastPaperId?: string;
  dueDate: string;
}
export interface LecturerAnalytics {
  topics: { topic: string; unitId: string; missRate: number }[];
  cases: { caseName: string; misses: number }[];
  unanswered: { query: string; count: number }[];
}

export type BillingCycle = "monthly" | "exam_season";
export interface BillingPlan {
  id: SubscriptionTier;
  name: { en: string; sw: string };
  badge: { en: string; sw: string };
  blurb: { en: string; sw: string };
  monthlyKes: number;
  examSeasonKes: number;
  dailyTutorLimit: number;
  durationDays: { monthly: number | null; exam_season: number | null };
  features: { en: string[]; sw: string[] };
}
export interface PaymentRecord {
  checkoutId: string;
  planId: string;
  billingCycle: BillingCycle;
  phoneMasked: string;
  amountKes: number;
  status: "pending" | "completed" | "confirmed" | "failed";
  receipt?: string;
  message: string;
  createdAt: string;
}
export interface SubscriptionStatus {
  tier: SubscriptionTier;
  status: string;
  billingCycle: BillingCycle;
  expiresAt: string | null;
  cancelledAt: string | null;
  dailyLimit: number | null;
  usedToday: number;
  remainingToday: number | null;
  bonusCredits?: number;
  payments: PaymentRecord[];
}
export interface MpesaCheckoutRequest {
  phone: string;
  plan: Exclude<SubscriptionTier, "free" | "institutional">;
  billingCycle?: BillingCycle;
}
export interface MpesaPaymentStatus {
  checkoutId: string;
  /** The live API reports a paid checkout as "completed"; demo mode uses "confirmed". */
  state: "pending" | "completed" | "confirmed" | "failed";
  plan: MpesaCheckoutRequest["plan"];
  billingCycle?: BillingCycle;
  amountKes: number;
  message: string;
  receipt?: string;
}

export interface CorpusDocument {
  id: string;
  title: string;
  type: "case" | "statute" | "constitution" | "theory" | "institution";
  unitId: string;
  citation: string;
  courtOrBody: string;
  year: number;
  licenceNote: string;
  sourceUrl: string;
  chunkCount: number;
  lastCheckedAt: string;
  status: "indexed" | "pending_review" | "retired";
  /** How later courts have treated a case. Only meaningful for cases. */
  treatment?: TreatmentStatus | undefined;
  history?: DocumentHistoryEntry[] | undefined;
}
export interface DocumentHistoryEntry {
  at: string;
  actor: string;
  change: string;
}
export interface UpdateDocumentRequest {
  title?: string;
  citation?: string;
  courtOrBody?: string;
  year?: number;
  unitId?: string;
  licenceNote?: string;
  sourceUrl?: string;
  treatment?: TreatmentStatus | undefined;
  status?: CorpusDocument["status"];
  markChecked?: boolean;
  note?: string;
}
export interface SyncLogEntry {
  id: string;
  ranAt: string;
  status: "success" | "partial";
  added: number;
  updated: number;
  note: string;
}

export type ReviewedAnswerStatus = "draft" | "approved" | "needs_fix" | "held";

export interface ReviewedAnswerItem {
  id: string;
  questionId: string;
  questionHash: string;
  questionText: string;
  unitId: string;
  mode: string;
  status: ReviewedAnswerStatus;
  answerMarkdown: string;
  sources: string[];
  reasoningCheck: string;
  gaps: string[];
  modelUsed: string;
  draftedAt: string;
  reviewerNote?: string | null;
  correctedAnswerMarkdown?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
}

export interface ReviewedAnswerCounts {
  total: number;
  approved: number;
  draft: number;
  needs_fix: number;
  held: number;
}

export interface CorpusSuggestionItem {
  id: string;
  questionId: string;
  unitId?: string | null;
  doctrineTopic?: string | null;
  note: string;
  createdBy?: string | null;
  createdAt: string;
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
  addedToEval?: boolean;
  assigneeId?: string | undefined;
  assigneeName?: string | undefined;
  classification?: FlagClassification | undefined;
  resolvedAt?: string | undefined;
}
export type FlagClassification = "corpus_error" | "ai_error" | "student_error" | "other";

export interface EvalTestResult {
  id: string;
  question: string;
  unitId: string;
  expected: string;
  actual: string;
  passed: boolean;
  origin: "suite" | "flag";
}
export interface EvalRun {
  ranAt: string;
  total: number;
  passed: number;
  passRate: number;
  results: EvalTestResult[];
}
export interface AdminUser {
  lastActiveAt?: string | undefined;
  id: string;
  name: string;
  email: string;
  phoneNumber?: string | null | undefined;
  role: UserRole;
  status: "active" | "suspended";
  institution: string;
}
export interface AdminPaymentTransaction {
  checkoutId: string;
  userId: string;
  userName: string;
  userEmail: string;
  phoneNumber: string;
  planId: string;
  billingCycle: string;
  amountKes: number;
  status: "pending" | "confirmed" | "failed" | string;
  receipt: string | null;
  message: string;
  createdAt: string;
}
export interface AdminPaymentsOverview {
  summary: {
    totalRevenueKes: number;
    confirmedCount: number;
    pendingCount: number;
    failedCount: number;
    activePaidPasses: number;
  };
  payments: AdminPaymentTransaction[];
}
export interface EvalHistoryPoint {
  ranAt: string;
  total: number;
  passed: number;
  passRate: number;
}
export interface UsageSettings {
  dailyBudgetKes: number;
  alertThresholdPct: number;
  studentDailyLimit: number;
  lecturerDailyLimit: number;
}
export interface Institution {
  id: string;
  name: string;
  plan: "free" | "pilot" | "campus";
  status: "active" | "paused";
  seatLimit: number;
  students: number;
  lecturers: number;
  queries30d: number;
  contact: string;
}
export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
  detail: string;
}
export interface InviteUserRequest {
  name: string;
  email: string;
  role: UserRole;
  institution: string;
}
export interface UsageCostMetrics {
  spendTodayKes: number;
  budgetUsedPct: number;
  daily: { date: string; queries: number; cached: number }[];
  cacheHitRate: number;
  estimatedSavingsKes: number;
  rateLimits: { userId: string; name: string; used: number; limit: number }[];
}
export interface StudyDataExport {
  exportedAt: string;
  profile: UserProfile;
  notes: SavedNote[];
  flashcards: FlashcardItem[];
  bookmarks: string[];
  chats: ChatSession[];
  offlinePacks: OfflinePack[];
  sessions?: unknown[];
  auditLogs?: unknown[];
  connect?: unknown;
}

export interface RegisterRequest {
  fullName: string;
  email: string;
  password: string;
  phoneNumber: string;
  deviceHash?: string;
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
  addToEval?: boolean;
  assigneeId?: string | undefined;
  classification?: FlagClassification | undefined;
}

// ---- Moot court ----
export type MootSide = "appellant" | "respondent";
export interface MootProblem {
  id: string;
  title: string;
  unitId: string;
  issue: string;
  rounds: number;
}
export interface MootAuthority {
  sourceId: string;
  label: string;
  used: boolean;
}
export interface MootRound {
  n: number;
  submission: string;
  opposing: string;
  benchQuestion: string;
  authoritiesUsed: string[];
}
export interface MootScoreItem {
  label: string;
  score: number;
  max: number;
  feedback: string;
}
export interface MootScorecard {
  score: number;
  outOf: number;
  band: string;
  items: MootScoreItem[];
  coaching?: { strengths: string[]; improvements: string[]; overall: string };
}
export interface MootSession {
  id: string;
  problemId: string;
  title: string;
  unitId: string;
  side: MootSide;
  issue: string;
  totalRounds: number;
  rounds: MootRound[];
  authorities: MootAuthority[];
  status: "active" | "complete";
  scorecard?: MootScorecard;
  createdAt: string;
}
export interface MootSubmitRequest {
  sessionId: string;
  submission: string;
}

// ---- Lecturer portal ---------------------------------------------------------------------------
// Privacy contract: student-level fields (name, email) are only ever returned for students whose
// `sharesData` is true. A real backend must enforce this server-side, not in the UI.
export interface ClassStudent {
  id: string;
  /** Real name when the student opted in, otherwise an anonymous label such as "Student 07". */
  label: string;
  email?: string | undefined;
  sharesData: boolean;
  status: "active" | "muted";
  masteryPct: number;
  lastActiveAt: string;
}
export interface LecturerClass {
  id: string;
  name: string;
  unitId: string;
  institution: string;
  joinCode: string;
  archived: boolean;
  createdAt: string;
  students: ClassStudent[];
}
export interface CreateClassRequest {
  name: string;
  unitId: string;
}
export type AssignmentStatus = "draft" | "published";
export type LatePolicy = "closed" | "penalty10" | "open";
export interface LecturerAssignment {
  id: string;
  classId: string;
  title: string;
  instructions: string;
  unitId: string;
  caseIds: string[];
  statutes: string[];
  readingList: string[];
  pastPaperId?: string | undefined;
  /** ISO date-time. */
  dueAt: string;
  releaseAt: string;
  latePolicy: LatePolicy;
  status: AssignmentStatus;
  nudgedAt?: string | undefined;
  createdAt: string;
  progress: { started: number; completed: number; overdue: number; total: number };
}
export interface SaveLecturerAssignmentRequest {
  id?: string | undefined;
  classId: string;
  title: string;
  instructions: string;
  unitId: string;
  caseIds: string[];
  statutes: string[];
  readingList: string[];
  pastPaperId?: string | undefined;
  dueAt: string;
  releaseAt: string;
  latePolicy: LatePolicy;
  status: AssignmentStatus;
}
export interface ExamCustomQuestion {
  id: string;
  text: string;
  marks: number;
}
export interface LecturerExam {
  id: string;
  classId: string;
  title: string;
  durationMins: number;
  paperIds: string[];
  custom: ExamCustomQuestion[];
  totalMarks: number;
  status: "draft" | "released" | "closed";
  releasedAt?: string | undefined;
  /** Scores out of totalMarks; empty until students submit. */
  scores: number[];
}
export interface SaveExamRequest {
  id?: string | undefined;
  classId: string;
  title: string;
  durationMins: number;
  paperIds: string[];
  custom: ExamCustomQuestion[];
}
export interface MarkingSubmission {
  id: string;
  classId: string;
  studentLabel: string;
  kind: "irac" | "moot";
  prompt: string;
  answer: string;
  aiMark: number;
  maxMark: number;
  aiComment: string;
  lecturerMark?: number | undefined;
  lecturerComment?: string | undefined;
  markedAt?: string | undefined;
  submittedAt: string;
}
export interface MarkSubmissionRequest {
  mark: number;
  comment: string;
}
export interface ClassInsights {
  classId: string;
  rangeDays: number;
  studentsActive: number;
  studentsTotal: number;
  topics: { topic: string; unitId: string; masteryPct: number }[];
  missedQuestions: { question: string; missRate: number; attempts: number }[];
  wrongAuthorities: { authority: string; correct: string; count: number }[];
  corpusGaps: { query: string; count: number }[];
  engagement: { day: string; active: number }[];
}
export type BriefReviewStatus = "pending" | "approved" | "changes_requested" | "rejected";
export interface BriefReviewEntry {
  at: string;
  by: string;
  status: BriefReviewStatus;
  note: string;
}
export interface BriefReview {
  briefId: string;
  status: BriefReviewStatus;
  history: BriefReviewEntry[];
}
export interface ReviewBriefRequest {
  status: Exclude<BriefReviewStatus, "pending">;
  note: string;
}
export interface LecturerMaterial {
  id: string;
  classId: string;
  title: string;
  uploadedAt: string;
  status: "uploaded" | "sent_to_admin";
}
export interface Announcement {
  id: string;
  classId: string;
  title: string;
  body: string;
  createdAt: string;
  pinned: boolean;
}
export interface CreateAnnouncementRequest {
  classId: string;
  title: string;
  body: string;
  pinned: boolean;
}
export interface LecturerSettings {
  displayName: string;
  title: string;
  notifyFlags: boolean;
  notifySubmissions: boolean;
  notifyWeeklyDigest: boolean;
  defaultShareStudentData: boolean;
}
export interface LecturerOverview {
  classes: number;
  students: number;
  awaitingMarking: number;
  openFlags: number;
  needsAttention: { kind: "marking" | "overdue" | "gap" | "review"; text: string; tab: string }[];
  recent: { at: string; text: string }[];
}

// ---- Onus Connect -----------------------------------------------------------------------

export type ConnectRoomType = "unit" | "campus" | "region";
export type ConnectPostKind = "question" | "discussion" | "resource";
export type ConnectReaction = "helpful" | "insightful";
export type ConnectReportTarget = "post" | "profile" | "challenge_entry";
export type ConnectReportReason =
  | "harassment"
  | "spam_contact"
  | "misinformation"
  | "off_topic"
  | "other";

export interface ConnectUnitReputation {
  unitId: string;
  points: number;
  rank: string;
}

export interface ConnectProfile {
  userId: string;
  handle: string;
  realName?: string | null;
  showRealName: boolean;
  institutionId?: string | null;
  institutionName?: string | null;
  studyLevel: StudyLevel;
  region?: string | null;
  bio: string;
  verified: boolean;
  verifiedAt?: string | null;
  isModerator: boolean;
  recruiterOptIn: boolean;
  isUnder18: boolean;
  profilePublic: boolean;
  totalPoints: number;
  rank: string;
  unitReputation: ConnectUnitReputation[];
  proAccess?: boolean;
}

export interface ConnectPublicProfile {
  handle: string;
  realName?: string;
  institutionName?: string | null;
  studyLevel: StudyLevel;
  region?: string | null;
  bio: string;
  verified: boolean;
  isModerator: boolean;
  totalPoints: number;
  rank: string;
  unitReputation: ConnectUnitReputation[];
}

export interface UpdateConnectProfileRequest {
  handle?: string;
  studyLevel?: StudyLevel;
  region?: string;
  bio?: string;
  showRealName?: boolean;
  recruiterOptIn?: boolean;
  isUnder18?: boolean;
  profilePublic?: boolean;
}

export interface ConnectRoom {
  id: string;
  slug: string;
  name: string;
  description: string;
  roomType: ConnectRoomType;
  unitId?: string | null;
  institutionId?: string | null;
  region?: string | null;
  isArchived: boolean;
  memberCount: number;
  postCount: number;
  joined: boolean;
  createdAt: string;
}

export interface ConnectPost {
  id: string;
  roomId: string;
  parentPostId?: string | null;
  kind: ConnectPostKind;
  title?: string | null;
  body: string;
  sourceId?: string | null;
  sourceLabel?: string | null;
  authorId: string;
  authorHandle: string;
  authorRealName?: string | null;
  authorInstitution?: string | null;
  authorStudyLevel?: StudyLevel | null;
  authorVerified: boolean;
  helpfulCount: number;
  insightfulCount: number;
  myReactions: ConnectReaction[];
  createdAt: string;
}

export interface CreateConnectPostRequest {
  kind: ConnectPostKind;
  title?: string;
  body: string;
  sourceId?: string;
  parentPostId?: string;
}

export interface ConnectBlock {
  userId: string;
  handle: string;
  createdAt: string;
}

export interface CreateConnectReportRequest {
  targetType: ConnectReportTarget;
  targetId: string;
  reason: ConnectReportReason;
  notes: string;
}

export interface ConnectLeaderboardEntry {
  rank: number;
  id: string;
  label: string;
  institutionName?: string | null;
  studyLevel?: StudyLevel | null;
  points: number;
  mootCount: number;
  quizCorrect: number;
  iracCount: number;
  streakDays: number;
}

export interface ConnectChallengeEntry {
  id: string;
  challengeId: string;
  authorHandle: string;
  authorInstitution?: string | null;
  answerText: string;
  iracScore: number;
  iracOutOf: number;
  iracBand: string;
  isFeatured: boolean;
  voteCount: number;
  myVote: boolean;
  createdAt: string;
}

export interface ConnectChallenge {
  id: string;
  briefId: string;
  briefName?: string | null;
  briefCitation?: string | null;
  unitId: string;
  title: string;
  prompt: string;
  startsAt: string;
  endsAt: string;
  cancelled: boolean;
  status: "scheduled" | "active" | "closed" | "cancelled";
  entryCount: number;
  myEntry?: ConnectChallengeEntry | null;
  entries?: ConnectChallengeEntry[];
}

export interface ConnectPeerReviewItem {
  id: string;
  unitId: string;
  paperId?: string | null;
  questionText: string;
  answerText: string;
  authorHandle: string;
  reviewerHandle?: string | null;
  peerFeedback?: string | null;
  peerScore?: number | null;
  aiReview?: IracReviewResponse | null;
  status: "open" | "claimed" | "reviewed";
  isMine: boolean;
  isMyClaim: boolean;
  createdAt: string;
  reviewedAt?: string | null;
}

export interface ConnectMatchmakingStatus {
  state: "idle" | "waiting" | "matched";
  unitId?: string | null;
  preferredSide?: "appellant" | "respondent" | "any" | null;
  groupId?: string | null;
  mootId?: string | null;
  opponentHandle?: string | null;
  opponentInstitution?: string | null;
}

export interface ConnectAdminReport {
  id: string;
  targetType: ConnectReportTarget;
  targetId: string;
  reason: ConnectReportReason;
  notes: string;
  status: "open" | "in_review" | "resolved" | "dismissed";
  reporterHandle?: string | null;
  reviewerNote?: string | null;
  actionTaken?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
}
