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
  RegisterRequest,
  ReviewFlagRequest,
  SourceCitation,
  UserProfile,
  UserRole,
} from "@/types/api";
export const units: LegalUnit[] = [
  {
    id: "contract",
    slug: "law-of-contract",
    name: "Law of Contract",
    code: "Cap. 23",
    description:
      "From the first offer to the final obligation. Understand the principles that make a promise enforceable.",
    documentCount: 8,
  },
  {
    id: "constitutional",
    slug: "constitutional-law",
    name: "Constitutional Law",
    code: "Constitution 2010",
    description:
      "The architecture of our rights. Explore constitutional principles, fair hearing, and the Bill of Rights.",
    documentCount: 12,
  },
];
const checked = "2026-11-24";
const constitution: SourceCitation = {
  id: "art50",
  index: 1,
  title: "Constitution of Kenya, 2010",
  type: "constitution",
  citation: "Article 50(1)",
  year: 2010,
  paragraphRef: "Art. 50(1)",
  excerpt:
    "Every person has the right to have any dispute that can be resolved by the application of law decided in a fair and public hearing before a court or, if appropriate, another independent and impartial tribunal or body.",
  sourceUrl: "https://new.kenyalaw.org/akn/ke/act/2010/constitution/eng@2010-09-03",
  lastCheckedAt: checked,
  verified: true,
};
const contract: SourceCitation = {
  id: "cap23",
  index: 1,
  title: "Law of Contract Act",
  type: "statute",
  citation: "Cap. 23, s. 2(1)",
  year: 1961,
  paragraphRef: "Section 2(1)",
  excerpt:
    "Save as may be provided by any written law for the time being in force, the common law of England relating to contract, as modified by the doctrines of equity, by the Acts of Parliament of the United Kingdom applicable by virtue of subsection (2) of this section and by the Acts of Parliament of the United Kingdom specified in the Schedule to this Act, to the extent and subject to the modifications mentioned in the said Schedule, shall extend and apply to Kenya.",
  sourceUrl: "https://new.kenyalaw.org/akn/ke/act/1961/43",
  lastCheckedAt: checked,
  verified: true,
};
export const briefs: CaseBrief[] = [
  {
    id: "pipeplastic",
    unitId: "contract",
    caseName: "National Bank of Kenya Ltd v Pipeplastic Samkolit (K) Ltd",
    citation: "[2001] eKLR",
    court: "Court of Appeal",
    year: 2001,
    facts:
      "A dispute arose over a loan agreement and the obligations the parties had agreed to. The lower court intervened in the contractual terms.",
    proceduralHistory: "The bank appealed against the High Court decision.",
    issues: ["May a court rewrite an agreement freely entered into by the parties?"],
    holding:
      "A court cannot rewrite a contract for the parties. The parties are bound by its terms unless coercion, fraud or undue influence is pleaded and proved.",
    ratioDecidendi:
      "Freedom of contract requires courts to enforce the bargain made, rather than substitute a different bargain.",
    statutesAndCasesCited: ["Law of Contract Act, Cap. 23"],
    sourceUrl: "https://new.kenyalaw.org/search/?q=National%20Bank%20Pipeplastic",
    lastCheckedAt: checked,
  },
  {
    id: "muruatetu",
    unitId: "constitutional",
    caseName: "Francis Karioko Muruatetu & another v Republic",
    citation: "[2017] eKLR",
    court: "Supreme Court",
    year: 2017,
    facts:
      "The petitioners challenged the mandatory death sentence imposed for murder, arguing that it prevented consideration of their individual circumstances.",
    proceduralHistory:
      "The constitutional challenge reached the Supreme Court after the petitioners’ convictions and sentences.",
    issues: [
      "Is a mandatory death sentence for murder consistent with the Constitution?",
      "Must a sentencing court consider mitigation?",
    ],
    holding:
      "The mandatory nature of the death sentence for murder was declared unconstitutional; the death penalty itself was not abolished.",
    ratioDecidendi:
      "A mandatory sentence deprives the court of discretion to consider mitigating circumstances and undermines fair-trial rights. The 2021 directions confined this decision to murder sentences.",
    statutesAndCasesCited: [
      "Constitution of Kenya, Article 50",
      "Penal Code, section 204",
      "Muruatetu directions (2021)",
    ],
    sourceUrl: "https://new.kenyalaw.org/search/?q=Muruatetu%202017",
    lastCheckedAt: checked,
  },
  {
    id: "carlill",
    unitId: "contract",
    caseName: "Carlill v Carbolic Smoke Ball Co",
    citation: "[1893] 1 QB 256",
    court: "Court of Appeal (England)",
    year: 1893,
    facts:
      "A company advertised a reward for anyone who contracted influenza after using its product as directed. Mrs Carlill did so and claimed the reward.",
    proceduralHistory: "The company appealed after Mrs Carlill succeeded at first instance.",
    issues: [
      "Can an advertisement be a unilateral offer?",
      "Can performance amount to acceptance?",
    ],
    holding:
      "The advertisement was a binding unilateral offer, accepted by performing its conditions.",
    ratioDecidendi:
      "A sufficiently definite promise can be made to the world; performance supplies acceptance and consideration. This is an English common-law teaching authority, not a Kenyan judgment.",
    statutesAndCasesCited: ["Law of Contract Act, section 2(1) (Kenyan reception context)"],
    sourceUrl: "https://www.bailii.org/ew/cases/EWCA/Civ/1892/1.html",
    lastCheckedAt: checked,
  },
  {
    id: "giella",
    unitId: "contract",
    caseName: "Giella v Cassman Brown & Co Ltd",
    citation: "[1973] EA 358",
    court: "Court of Appeal for East Africa",
    year: 1973,
    facts:
      "The applicant sought an interlocutory injunction in a dispute involving contractual obligations.",
    proceduralHistory:
      "The appeal concerned the conditions for granting interim injunctive relief.",
    issues: ["What conditions govern an interlocutory injunction?"],
    holding:
      "The applicant must establish a prima facie case with a probability of success, show irreparable injury, and, if the court is in doubt, the balance of convenience is considered.",
    ratioDecidendi:
      "Interim relief balances the merits and the risk of injury pending final determination.",
    statutesAndCasesCited: ["Civil Procedure Rules, injunction provisions"],
    sourceUrl: "https://new.kenyalaw.org/search/?q=Giella%20Cassman%20Brown",
    lastCheckedAt: checked,
  },
];
function initialDocuments(): CorpusDocument[] {
  return [constitution, contract].map((s) => ({
    id: s.id,
    title: s.title,
    type: s.type,
    unitId: s.id === "art50" ? "constitutional" : "contract",
    citation: s.citation,
    courtOrBody: "Parliament of Kenya",
    year: s.year ?? 2010,
    licenceNote: "Educational demo — licence requires confirmation before launch",
    sourceUrl: s.sourceUrl,
    chunkCount: 1,
    lastCheckedAt: checked,
    status: "indexed",
  }));
}
let user: UserProfile | null = null;
let sessions: ChatSession[] = [];
let documents: CorpusDocument[] | null = null;
let flags: FlaggedItem[] = [];
let accounts: { profile: UserProfile; password: string }[] = [];
export function demoProfile(role: UserRole): UserProfile {
  return {
    id: `demo-${role}`,
    fullName: role === "admin" ? "Amani Mwangi" : "Wanjiku Kamau",
    email: `${role}@onus.demo`,
    role,
    institution: role === "admin" ? "Onus AI" : "University of Nairobi",
    studyLevel: "LLB_3",
  };
}
function requireUser() {
  if (!user) throw new Error("Please sign in to continue.");
  return user;
}
function requireAdmin() {
  if (requireUser().role !== "admin") throw new Error("This screen is for administrators only.");
}
function id() {
  return crypto.randomUUID();
}
function copy<T>(value: T): T {
  return structuredClone(value);
}
export function buildAnswer(
  question: string,
  unitId: string,
  mode: AskTutorRequest["mode"],
): Pick<AskTutorResponse["assistantMessage"], "contentMarkdown" | "verification" | "sources"> {
  const q = question.toLowerCase();
  const brief = briefs.find(
    (b) =>
      q.includes(b.id) ||
      q.includes(b.caseName.toLowerCase()) ||
      (b.id === "pipeplastic" && q.includes("national bank")),
  );
  const fair = unitId === "constitutional" && /article 50|fair hearing|fair trial/.test(q);
  const consideration =
    unitId === "contract" &&
    /consideration|privity|offer|acceptance|contract/.test(q) &&
    !/imaginary|2099|roscorla|privity/.test(q);
  if (!brief && !fair && !consideration)
    return {
      contentMarkdown: "I couldn't verify a source for that in the current Kenyan law corpus",
      verification: {
        status: "not_found",
        verifiedCount: 0,
        unverifiedFilteredCount: 0,
        note: "No supported match in the small demonstration corpus.",
      },
      sources: [],
    };
  const source = fair ? constitution : contract;
  const sources: SourceCitation[] = brief
    ? [
        {
          id: brief.id,
          index: 1,
          title: brief.caseName,
          type: "case",
          citation: brief.citation,
          court: brief.court,
          year: brief.year,
          excerpt: brief.holding,
          paragraphRef: "Demo summary — not a verbatim judgment excerpt",
          sourceUrl: brief.sourceUrl,
          lastCheckedAt: checked,
          verified: true,
        },
      ]
    : [source];
  const rule =
    brief?.holding ??
    (fair
      ? "Article 50(1) protects a fair and public hearing before an independent and impartial court or tribunal. Article 50(2) concerns accused persons in criminal trials. Fair administrative action is separately protected by Article 47."
      : "Section 2(1) of the Law of Contract Act receives English common-law contract principles, subject to Kenyan written law and the stated modifications. Consideration is the value exchanged for a promise; it need not be an equal price.");
  let contentMarkdown = "";
  if (mode === "case_brief" && brief)
    contentMarkdown = `## Citation\n${brief.caseName} ${brief.citation}\n## Court\n${brief.court} · ${brief.year}\n## Facts\n${brief.facts}\n## Issues\n${brief.issues.join(" ")}\n## Holding\n${brief.holding}\n## Ratio Decidendi\n${brief.ratioDecidendi}`;
  else if (mode === "case_brief")
    contentMarkdown = `## Statutory source, not a case\nThis verified demo topic is grounded in ${source.title}, ${source.citation}. A statutory provision cannot be presented as a case brief.\n## Key rule\n${rule}`;
  else if (mode === "exam_answer")
    contentMarkdown = `## Issue\n${fair ? "Whether the hearing meets the constitutional standard of fairness." : brief ? "Whether the court should apply the principle in this authority." : "Whether the promise is enforceable under the applicable contract principles."}\n## Rule — statute & case law\n${rule}\n## Application\nIdentify the relevant facts in the problem, then connect each fact to the legal rule. Do not assume facts that the question does not supply. ${fair ? "Consider the independence of the decision-maker and the opportunity to be heard." : "Identify the parties’ promises and the terms actually agreed."}\n## Conclusion\nThe conclusion depends on those facts. State the legal position and any factual uncertainty, rather than treating this outline as a final answer.`;
  else
    contentMarkdown = `## Let's make it clear.\n${rule}\n## Think of it this way\n${fair ? "Imagine your university deciding a dispute that affects you. A fair hearing means a genuine opportunity to present your side to an impartial decision-maker. The exact constitutional provision depends on the type of decision." : "Imagine agreeing to buy a classmate’s textbook. Their promise to hand over the book and your promise to pay are the exchange. Start with the agreement the parties actually made."}\n## The key takeaway\n${brief?.ratioDecidendi ?? (fair ? "Do not conflate Article 47, Article 50(1), and Article 50(2); each has a different setting." : "Start with the statutory reception rule, then check a specific authority for the particular contract issue. This small demo does not cover every exception.")}`;
  return {
    contentMarkdown,
    verification: {
      status: "verified",
      verifiedCount: sources.length,
      unverifiedFilteredCount: 0,
      note: "Illustrative demo matching only; no live citation verification has taken place.",
    },
    sources,
  };
}
export const mockApi = {
  me: () => copy(user),
  login: (email: string, password: string, role?: UserRole) => {
    if (role) {
      user = demoProfile(role);
      return copy(user);
    }
    const account = accounts.find(
      (a) => a.profile.email.toLowerCase() === email.toLowerCase() && a.password === password,
    );
    if (!account)
      throw new Error(
        "Email or password not recognised. Use a demo account or create a demo profile.",
      );
    user = copy(account.profile);
    return copy(user);
  },
  register: (data: RegisterRequest) => {
    if (accounts.some((a) => a.profile.email.toLowerCase() === data.email.toLowerCase()))
      throw new Error("An account with this email already exists in this demo.");
    user = {
      id: id(),
      fullName: data.fullName,
      email: data.email,
      role: "student",
      studyLevel: data.studyLevel,
      ...(data.institution ? { institution: data.institution } : {}),
    };
    accounts.push({ profile: copy(user), password: data.password });
    return copy(user);
  },
  logout: () => {
    user = null;
  },
  forgotPassword: () => ({
    message: "Demo only: no reset email is sent. In connected mode your service handles the email.",
  }),
  switchRole: (role: UserRole) => {
    requireUser();
    user = demoProfile(role);
    return copy(user);
  },
  getUnits: () => copy(units),
  getChats: () => {
    requireUser();
    return copy(sessions);
  },
  getChat: (chatId: string) => {
    requireUser();
    const session = sessions.find((s) => s.id === chatId);
    if (!session) throw new Error("This study session was not found. Start a new query.");
    return copy(session);
  },
  deleteChat: (chatId: string) => {
    requireUser();
    sessions = sessions.filter((s) => s.id !== chatId);
  },
  askTutor: (req: AskTutorRequest): AskTutorResponse => {
    requireUser();
    const now = new Date().toISOString();
    const existing = req.chatId ? sessions.find((s) => s.id === req.chatId) : undefined;
    if (req.chatId && !existing) throw new Error("This study session was not found.");
    const session = existing ?? {
      id: id(),
      title: req.question.slice(0, 55),
      unitId: req.unitId,
      updatedAt: now,
      messages: [],
    };
    const userMessage = {
      id: id(),
      role: "user" as const,
      contentMarkdown: req.question,
      mode: req.mode,
      unitId: req.unitId,
      createdAt: now,
    };
    const assistantMessage = {
      id: id(),
      role: "assistant" as const,
      mode: req.mode,
      unitId: req.unitId,
      createdAt: now,
      ...buildAnswer(req.question, req.unitId, req.mode),
    };
    session.messages.push(userMessage, assistantMessage);
    session.updatedAt = now;
    if (!existing) sessions.unshift(session);
    return copy({ chatId: session.id, userMessage, assistantMessage });
  },
  flagAnswer: (req: FlagAnswerRequest) => {
    requireUser();
    const session = sessions.find((s) => s.messages.some((m) => m.id === req.messageId));
    const msg = session?.messages.find((m) => m.id === req.messageId);
    if (!msg || !session) throw new Error("Answer not found.");
    msg.flagged = true;
    const question = session.messages[session.messages.indexOf(msg) - 1]?.contentMarkdown ?? "";
    const flag: FlaggedItem = {
      id: id(),
      messageId: msg.id,
      question,
      answerPreview: msg.contentMarkdown.slice(0, 230),
      reason: req.reason,
      studentNotes: req.notes,
      status: "open",
      createdAt: new Date().toISOString(),
    };
    flags.unshift(flag);
    return copy(flag);
  },
  getBriefs: () => copy(briefs),
  getBrief: (briefId: string) => {
    const brief = briefs.find((b) => b.id === briefId);
    if (!brief) throw new Error("Case brief not found.");
    return copy(brief);
  },
  getDocuments: () => {
    requireAdmin();
    documents ??= initialDocuments();
    return copy(documents);
  },
  addDocument: (data: DocumentMetadataRequest) => {
    requireAdmin();
    documents ??= initialDocuments();
    const doc: CorpusDocument = {
      ...data,
      id: id(),
      chunkCount: 0,
      lastCheckedAt: new Date().toISOString().slice(0, 10),
      status: "pending_review",
    };
    documents.unshift(doc);
    return copy(doc);
  },
  getFlags: () => {
    requireAdmin();
    return copy(flags);
  },
  reviewFlag: (flagId: string, data: ReviewFlagRequest) => {
    requireAdmin();
    const flag = flags.find((f) => f.id === flagId);
    if (!flag) throw new Error("Flag not found.");
    Object.assign(flag, data);
    return copy(flag);
  },
};
