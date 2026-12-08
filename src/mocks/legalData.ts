import type {
  AskTutorRequest,
  AskTutorResponse,
  CaseBrief,
  ChatMessage,
  ChatSession,
  CorpusDocument,
  DocumentMetadataRequest,
  FlagAnswerRequest,
  FlaggedItem,
  Language,
  RegisterRequest,
  ReviewFlagRequest,
  SourceCitation,
  TutorMode,
  UpdateProfileRequest,
  UserProfile,
  UserRole,
  VerificationSummary,
} from "@/types/api";
import {
  briefs as corpusBriefs,
  checked,
  sourceMap,
  topicById,
  topics,
  unitList,
  type Topic,
} from "./corpus";
import { load, save } from "./store";

export const units = unitList;
export const briefs = corpusBriefs;

// ---- shared mock state (user, chats, flags are kept in browser storage) -----------------------
let userState: UserProfile | null | undefined;
let sessionsState: ChatSession[] | undefined;
let flagsState: FlaggedItem[] | undefined;
let documents: CorpusDocument[] | null = null;
const accounts: { profile: UserProfile; password: string }[] = [];

export const currentUser = (): UserProfile | null => {
  if (userState === undefined) userState = load<UserProfile | null>("user", null);
  return userState;
};
const setUser = <T extends UserProfile | null>(u: T): T => {
  userState = u;
  save("user", u);
  return u;
};
const getSessions = (): ChatSession[] => (sessionsState ??= load<ChatSession[]>("sessions", []));
const putSessions = (s: ChatSession[]) => {
  sessionsState = s;
  save("sessions", s);
};
export const getFlagList = (): FlaggedItem[] => (flagsState ??= load<FlaggedItem[]>("flags", []));
export const putFlagList = (f: FlaggedItem[]) => {
  flagsState = f;
  save("flags", f);
};
export function resetMockState() {
  userState = undefined;
  sessionsState = undefined;
  flagsState = undefined;
  documents = null;
}

export function demoProfile(role: UserRole): UserProfile {
  const base = {
    language: "en" as Language,
    lowDataMode: false,
    studyLevel: "LLB_3" as const,
  };
  if (role === "admin")
    return {
      ...base,
      id: "demo-admin",
      fullName: "Amani Mwangi",
      email: "admin@onus.demo",
      role,
      institution: "Onus AI",
      subscriptionTier: "institutional",
    };
  if (role === "lecturer")
    return {
      ...base,
      id: "demo-lecturer",
      fullName: "Advocate Grace Otieno",
      email: "lecturer@onus.demo",
      role,
      institution: "University of Nairobi",
      subscriptionTier: "institutional",
    };
  return {
    ...base,
    id: "demo-student",
    fullName: "Wanjiku Kamau",
    email: "student@onus.demo",
    role,
    institution: "University of Nairobi",
    subscriptionTier: "free",
  };
}
export function requireUser() {
  const u = currentUser();
  if (!u) throw new Error("Please sign in to continue.");
  return u;
}
export function requireStaff() {
  if (requireUser().role === "student") throw new Error("This screen is for lecturers and administrators only.");
}
export function requireAdmin() {
  if (requireUser().role !== "admin") throw new Error("This screen is for administrators only.");
}
export const newId = () => crypto.randomUUID();
export const copy = <T>(value: T): T => structuredClone(value);
export const updateUser = (patch: Partial<UserProfile>) => {
  const u = requireUser();
  return setUser({ ...u, ...patch });
};

// ---- lecturer endorsements ("Reviewed by Lecturer") -------------------------------------------
const REVIEWER = "Advocate Otieno (Lecturer, University of Nairobi)";
const seedEndorse = (): Record<string, string> => ({
  muruatetu: REVIEWER,
  giella: REVIEWER,
  mrao: REVIEWER,
  pipeplastic: REVIEWER,
});
export const getEndorsements = () => load<Record<string, string>>("endorse", seedEndorse());
export function setEndorsement(id: string, on: boolean, reviewer = REVIEWER) {
  const all = getEndorsements();
  if (on) all[id] = reviewer;
  else delete all[id];
  save("endorse", all);
}
export function applyReview(list: SourceCitation[]): SourceCitation[] {
  const e = getEndorsements();
  return list.map((x) => (e[x.id] ? { ...x, reviewedBy: e[x.id] as string } : { ...x }));
}
export function briefsWithReview(): CaseBrief[] {
  const e = getEndorsements();
  return copy(briefs).map((x) => (e[x.id] ? { ...x, reviewedBy: e[x.id] as string } : x));
}

// ---- tutor engine -----------------------------------------------------------------------------
const NOT_FOUND = "I couldn't verify a source for that in the current Kenyan law corpus";
export interface AnswerBody {
  contentMarkdown: string;
  verification: VerificationSummary;
  sources: SourceCitation[];
  topicId?: string;
}
export interface AnswerOptions {
  language?: Language;
  lastTopicId?: string;
  lastMode?: TutorMode;
}
export function findTopic(question: string): Topic | undefined {
  if (/imaginary|2099/i.test(question)) return undefined;
  return topics.find((t) => t.re.test(question));
}
const en = {
  clear: "Let's make it clear.",
  way: "Think of it this way",
  key: "The key takeaway",
  issue: "Issue",
  rule: "Rule — statute & case law",
  app: "Application",
  concl: "Conclusion",
  conclText:
    "The conclusion depends on those facts. State the legal position and any factual uncertainty, rather than treating this outline as a final answer.",
};
const sw = {
  clear: "Tufafanue wazi.",
  way: "Fikiria hivi",
  key: "Jambo kuu la kukumbuka",
  issue: "Suala",
  rule: "Kanuni — sheria na kesi",
  app: "Matumizi",
  concl: "Hitimisho",
  conclText:
    "Hitimisho linategemea ukweli wa kesi. Eleza msimamo wa kisheria na mashaka yoyote ya kiukweli badala ya kuchukulia muhtasari huu kama jibu la mwisho.",
};
export function buildAnswer(
  question: string,
  _unitId: string,
  mode: TutorMode,
  opts: AnswerOptions = {},
): AnswerBody {
  const matched = findTopic(question);
  const followUp = (mode === "socratic" || mode === "moot") && !matched;
  const topic = matched ?? (followUp && opts.lastTopicId ? topicById(opts.lastTopicId) : undefined);
  if (!topic)
    return {
      contentMarkdown: NOT_FOUND,
      verification: {
        status: "not_found",
        verifiedCount: 0,
        unverifiedFilteredCount: 0,
        note: "No supported match in the small demonstration corpus.",
      },
      sources: [],
    };
  const sources: SourceCitation[] = topic.sourceIds
    .map((id) => sourceMap.get(id))
    .filter((x): x is SourceCitation => !!x)
    .map((x, i) => ({ ...x, index: i + 1 }));
  const brief = topic.briefId ? briefs.find((x) => x.id === topic.briefId) : undefined;
  const lang = opts.language === "sw" ? sw : en;
  const swa = opts.language === "sw";
  const rule = swa ? topic.sw.rule : topic.rule;
  const analogy = swa ? topic.sw.analogy : topic.analogy;
  const takeaway = swa ? topic.sw.takeaway : topic.takeaway;
  let md = "";
  if (mode === "case_brief" && brief)
    md = `## Citation\n${brief.caseName} ${brief.citation}\n## Court\n${brief.court} · ${brief.year}\n## Facts\n${brief.facts}\n## Issues\n${brief.issues.join(" ")}\n## Holding\n${brief.holding}\n## Ratio Decidendi\n${brief.ratioDecidendi}`;
  else if (mode === "case_brief")
    md = `## Statutory source, not a case\nThis verified demo topic is grounded in ${sources[0]?.title ?? "the corpus"}, ${sources[0]?.citation ?? ""}. A statutory provision cannot be presented as a case brief.\n## Key rule\n${rule}`;
  else if (mode === "exam_answer")
    md = `## ${lang.issue}\n${topic.issue}\n## ${lang.rule}\n${rule}\n## ${lang.app}\n${topic.application}\n## ${lang.concl}\n${lang.conclText}`;
  else if (mode === "socratic") {
    const reveal = opts.lastMode === "socratic" && opts.lastTopicId === topic.id;
    md = reveal
      ? `## You're reasoning in the right direction\n${rule}\n## Where to sharpen your answer\n${takeaway}`
      : `## Let's reason it out\nBefore I give you the rule, try these two questions:\n- ${topic.socratic[0]}\n- ${topic.socratic[1]}\n## A pointer\n${topic.hint}\nReply with your reasoning, and I'll check it against the sources.`;
  } else if (mode === "moot")
    md = `## Opposing counsel's challenge\nYou argued: “${question.trim().slice(0, 240)}”\nOpposing counsel responds:\n${topic.counter.map((c) => `- ${c}`).join("\n")}\n## Questions from the bench\n${topic.bench.map((c) => `- ${c}`).join("\n")}\n## Authorities to check\n${rule}`;
  else md = `## ${lang.clear}\n${rule}\n## ${lang.way}\n${analogy}\n## ${lang.key}\n${takeaway}`;
  if (swa && mode !== "case_brief")
    md += `\n_Maelezo: mamlaka za kisheria zimetajwa kwa majina na manukuu yake ya asili._`;
  return {
    contentMarkdown: md,
    topicId: topic.id,
    verification: {
      status: "verified",
      verifiedCount: sources.length,
      unverifiedFilteredCount: 0,
      note: "Illustrative demo matching only; no live citation verification has taken place.",
    },
    sources,
  };
}

function initialDocuments(): CorpusDocument[] {
  return [...sourceMap.values()].map((s, i) => ({
    id: s.id,
    title: s.title,
    type: s.type,
    unitId: s.unitId ?? "contract",
    citation: s.citation,
    courtOrBody: s.court ?? "Parliament of Kenya",
    year: s.year ?? 2010,
    licenceNote: "Educational demo — licence requires confirmation before launch",
    sourceUrl: s.sourceUrl,
    chunkCount: 3 + ((i * 7) % 14),
    lastCheckedAt: checked,
    status: "indexed",
  }));
}
const accountsHint =
  "Email or password not recognised. Use a demo account or create a demo profile.";

export const mockApi = {
  me: () => copy(currentUser()),
  login: (email: string, password: string, role?: UserRole) => {
    if (role) return copy(setUser(demoProfile(role)));
    const account = accounts.find(
      (a) => a.profile.email.toLowerCase() === email.toLowerCase() && a.password === password,
    );
    if (!account) throw new Error(accountsHint);
    return copy(setUser(copy(account.profile)));
  },
  register: (data: RegisterRequest) => {
    if (accounts.some((a) => a.profile.email.toLowerCase() === data.email.toLowerCase()))
      throw new Error("An account with this email already exists in this demo.");
    const profile: UserProfile = {
      id: newId(),
      fullName: data.fullName,
      email: data.email,
      role: "student",
      studyLevel: data.studyLevel,
      language: "en",
      lowDataMode: false,
      subscriptionTier: "free",
      ...(data.institution ? { institution: data.institution } : {}),
    };
    accounts.push({ profile: copy(profile), password: data.password });
    return copy(setUser(profile));
  },
  logout: () => {
    setUser(null);
  },
  forgotPassword: () => ({
    message: "Demo only: no reset email is sent. In connected mode your service handles the email.",
  }),
  switchRole: (role: UserRole) => {
    const u = requireUser();
    return copy(
      setUser({ ...demoProfile(role), language: u.language, lowDataMode: u.lowDataMode }),
    );
  },
  updateProfile: (patch: UpdateProfileRequest) => {
    const u = requireUser();
    const next: UserProfile = { ...u };
    if (patch.fullName !== undefined) next.fullName = patch.fullName;
    if (patch.institution !== undefined) next.institution = patch.institution;
    if (patch.studyLevel !== undefined) next.studyLevel = patch.studyLevel;
    if (patch.language !== undefined) next.language = patch.language;
    if (patch.lowDataMode !== undefined) next.lowDataMode = patch.lowDataMode;
    return copy(setUser(next));
  },
  getUnits: () => copy(units),
  getChats: () => {
    requireUser();
    return copy(getSessions());
  },
  getChat: (chatId: string) => {
    requireUser();
    const session = getSessions().find((s) => s.id === chatId);
    if (!session) throw new Error("This study session was not found. Start a new query.");
    return copy(session);
  },
  deleteChat: (chatId: string) => {
    requireUser();
    putSessions(getSessions().filter((s) => s.id !== chatId));
  },
  askTutor: (req: AskTutorRequest): AskTutorResponse => {
    const u = requireUser();
    const sessions = getSessions();
    const now = new Date().toISOString();
    const existing = req.chatId ? sessions.find((s) => s.id === req.chatId) : undefined;
    if (req.chatId && !existing) throw new Error("This study session was not found.");
    const session: ChatSession = existing ?? {
      id: newId(),
      title: req.question.slice(0, 55),
      unitId: req.unitId,
      updatedAt: now,
      messages: [],
    };
    const lastAssistant = [...session.messages].reverse().find((m) => m.role === "assistant");
    const language = req.language ?? u.language;
    const userMessage: ChatMessage = {
      id: newId(),
      role: "user",
      contentMarkdown: req.question,
      mode: req.mode,
      unitId: req.unitId,
      language,
      createdAt: now,
    };
    const body = buildAnswer(req.question, req.unitId, req.mode, {
      language,
      ...(lastAssistant?.topicId ? { lastTopicId: lastAssistant.topicId } : {}),
      ...(lastAssistant?.mode ? { lastMode: lastAssistant.mode } : {}),
    });
    const reviewed = applyReview(body.sources);
    const reviewer = reviewed.find((x) => x.reviewedBy)?.reviewedBy;
    const assistantMessage: ChatMessage = {
      id: newId(),
      role: "assistant",
      mode: req.mode,
      unitId: req.unitId,
      language,
      createdAt: now,
      contentMarkdown: body.contentMarkdown,
      sources: reviewed,
      verification: reviewer ? { ...body.verification, reviewedBy: reviewer } : body.verification,
      ...(body.topicId ? { topicId: body.topicId } : {}),
    };
    session.messages.push(userMessage, assistantMessage);
    session.updatedAt = now;
    if (!existing) sessions.unshift(session);
    putSessions(sessions);
    return copy({ chatId: session.id, userMessage, assistantMessage });
  },
  flagAnswer: (req: FlagAnswerRequest) => {
    requireUser();
    const sessions = getSessions();
    const session = sessions.find((s) => s.messages.some((m) => m.id === req.messageId));
    const msg = session?.messages.find((m) => m.id === req.messageId);
    if (!msg || !session) throw new Error("Answer not found.");
    msg.flagged = true;
    putSessions(sessions);
    const question = session.messages[session.messages.indexOf(msg) - 1]?.contentMarkdown ?? "";
    const flag: FlaggedItem = {
      id: newId(),
      messageId: msg.id,
      question,
      answerPreview: msg.contentMarkdown.slice(0, 230),
      reason: req.reason,
      studentNotes: req.notes,
      status: "open",
      createdAt: new Date().toISOString(),
    };
    putFlagList([flag, ...getFlagList()]);
    return copy(flag);
  },
  getBriefs: () => briefsWithReview(),
  getBrief: (briefId: string) => {
    const brief = briefsWithReview().find((x) => x.id === briefId);
    if (!brief) throw new Error("Case brief not found.");
    return brief;
  },
  getDocuments: () => {
    requireAdmin();
    documents ??= load<CorpusDocument[]>("documents", initialDocuments());
    return copy(documents);
  },
  addDocument: (data: DocumentMetadataRequest) => {
    requireAdmin();
    documents ??= load<CorpusDocument[]>("documents", initialDocuments());
    const doc: CorpusDocument = {
      ...data,
      id: newId(),
      chunkCount: 0,
      lastCheckedAt: new Date().toISOString().slice(0, 10),
      status: "pending_review",
    };
    documents.unshift(doc);
    save("documents", documents);
    return copy(doc);
  },
  getFlags: () => {
    requireStaff();
    return copy(getFlagList());
  },
  reviewFlag: (flagId: string, data: ReviewFlagRequest) => {
    requireStaff();
    const list = getFlagList();
    const flag = list.find((f) => f.id === flagId);
    if (!flag) throw new Error("Flag not found.");
    flag.status = data.status;
    flag.reviewerNote = data.reviewerNote;
    if (data.addToEval) flag.addedToEval = true;
    putFlagList(list);
    return copy(flag);
  },
};
