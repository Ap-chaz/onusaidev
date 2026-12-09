// Demo lecturer-portal data. Everything here is seeded, deterministic and stored in localStorage.
// Marks produced by the "AI" are illustrative heuristics, never real grading. A real backend must
// enforce the privacy rule in getClasses(): student-level fields only for students who opted in.
import type {
  Announcement,
  BriefReview,
  ClassInsights,
  ClassStudent,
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
} from "@/types/api";
import { currentUser, getFlagList, newId, requireStaff } from "./legalData";
import { logAudit } from "./audit";
import { load, save } from "./store";
import * as study from "./studyData";

const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString();
const who = () => currentUser()?.fullName ?? "Lecturer";
const NAMES = ["Achieng Otieno", "Brian Kiptoo", "Cynthia Wanjiru", "David Mutua", "Esther Njeri", "Faith Chebet", "Gideon Omondi", "Halima Hassan", "Ian Kamau", "Joy Akinyi", "Kevin Mwangi", "Lilian Naliaka", "Moses Wekesa", "Naomi Cherono", "Oscar Odhiambo", "Purity Mumbi", "Quincy Barasa", "Ruth Wambui", "Samuel Kariuki", "Tabitha Atieno", "Victor Rono", "Winnie Muthoni"];

type Stored = { classes: LecturerClass[] };
const seedStudents = (prefix: string, count: number, offset: number): ClassStudent[] =>
  Array.from({ length: count }, (_, i) => {
    const name = NAMES[(i + offset) % NAMES.length] ?? "Student";
    const shares = i % 5 !== 0; // roughly 80% opt in; the rest stay anonymous
    return {
      id: `${prefix}-s${i + 1}`,
      label: shares ? name : `Student ${String(i + 1).padStart(2, "0")}`,
      ...(shares ? { email: `${name.split(" ")[0]?.toLowerCase()}@student.demo` } : {}),
      sharesData: shares,
      status: "active" as const,
      masteryPct: 38 + ((i * 13 + offset * 7) % 55),
      lastActiveAt: iso(-((i * 3 + offset) % 9)),
    };
  });
const seedClasses = (): LecturerClass[] => [
  { id: "c1", name: "LLB 3 Contract (UoN)", unitId: "contract", institution: "University of Nairobi", joinCode: "CNTR-4821", archived: false, createdAt: iso(-60), students: seedStudents("c1", 22, 0) },
  { id: "c2", name: "KSL ATP Civil Litigation", unitId: "civil-litigation", institution: "Kenya School of Law", joinCode: "CVLT-7305", archived: false, createdAt: iso(-45), students: seedStudents("c2", 16, 5) },
];
const classes = () => load<LecturerClass[]>("lec.classes", seedClasses());
const saveClasses = (c: LecturerClass[]) => save("lec.classes", c);
const classById = (id: string) => {
  const c = classes().find((x) => x.id === id);
  if (!c) throw new Error("That class no longer exists.");
  return c;
};

/** Privacy gate: anonymise students who have not opted in. */
const redact = (c: LecturerClass): LecturerClass => ({
  ...c,
  students: c.students.map((s) => (s.sharesData ? s : { ...s, email: undefined })),
});
export function getClasses(): LecturerClass[] {
  requireStaff();
  return classes().map(redact);
}
export function createClass(req: CreateClassRequest): LecturerClass {
  requireStaff();
  if (!req.name.trim()) throw new Error("Give the class a name.");
  const c: LecturerClass = { id: newId(), name: req.name.trim(), unitId: req.unitId, institution: currentUser()?.institution ?? "Institution", joinCode: `${req.unitId.slice(0, 4).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`, archived: false, createdAt: new Date().toISOString(), students: [] };
  saveClasses([c, ...classes()]);
  logAudit(who(), "class.create", c.name, "Class created.");
  return c;
}
export function updateClass(id: string, patch: { archived?: boolean; rotateCode?: boolean; name?: string }): LecturerClass {
  requireStaff();
  const all = classes();
  const c = classById(id);
  if (patch.archived !== undefined) c.archived = patch.archived;
  if (patch.name?.trim()) c.name = patch.name.trim();
  if (patch.rotateCode) c.joinCode = `${c.unitId.slice(0, 4).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
  saveClasses(all.map((x) => (x.id === id ? c : x)));
  return redact(c);
}
export function setStudent(classId: string, studentId: string, action: "mute" | "unmute" | "remove"): LecturerClass {
  requireStaff();
  const all = classes();
  const c = classById(classId);
  if (action === "remove") c.students = c.students.filter((s) => s.id !== studentId);
  else c.students = c.students.map((s) => (s.id === studentId ? { ...s, status: action === "mute" ? "muted" : "active" } : s));
  saveClasses(all.map((x) => (x.id === classId ? c : x)));
  logAudit(who(), `class.student.${action}`, c.name, `Student ${studentId} ${action}d.`);
  return redact(c);
}

// ---- Assignments ----------------------------------------------------------------------------
type StoredAssignment = Omit<LecturerAssignment, "progress"> & { started: number; completed: number };
const seedAssignments = (): StoredAssignment[] => [
  { id: "la1", classId: "c1", title: "Week 6: Consideration and privity", instructions: "Read both cases, then answer the past question in IRAC form. Cite section numbers.", unitId: "contract", caseIds: ["dunlop", "carlill"], statutes: ["Law of Contract Act (Cap. 23), s. 3"], readingList: ["Chitty on Contracts, ch. 4"], pastPaperId: "p1", dueAt: iso(5), releaseAt: iso(-2), latePolicy: "penalty10", status: "published", createdAt: iso(-2), started: 15, completed: 9 },
  { id: "la2", classId: "c2", title: "Injunction drafting clinic", instructions: "Draft an application for an interlocutory injunction using the Giella v Cassman Brown test.", unitId: "civil-litigation", caseIds: ["giella", "mrao"], statutes: ["Civil Procedure Rules, Order 40"], readingList: [], pastPaperId: "p2", dueAt: iso(9), releaseAt: iso(-1), latePolicy: "closed", status: "published", createdAt: iso(-1), started: 6, completed: 2 },
  { id: "la3", classId: "c1", title: "Week 4: Offer and acceptance", instructions: "Revision reading before the CAT.", unitId: "contract", caseIds: ["carlill"], statutes: [], readingList: [], dueAt: iso(-6), releaseAt: iso(-14), latePolicy: "open", status: "published", createdAt: iso(-14), started: 21, completed: 17 },
  { id: "la4", classId: "c1", title: "Week 8: Vitiating factors (draft)", instructions: "", unitId: "contract", caseIds: [], statutes: [], readingList: [], dueAt: iso(14), releaseAt: iso(10), latePolicy: "closed", status: "draft", createdAt: iso(0), started: 0, completed: 0 },
];
const storedAssignments = () => load<StoredAssignment[]>("lec.assignments", seedAssignments());
const toAssignment = (a: StoredAssignment): LecturerAssignment => {
  const total = classes().find((c) => c.id === a.classId)?.students.length ?? 0;
  const { started, completed, ...rest } = a;
  const overdue = a.status === "published" && new Date(a.dueAt).getTime() < Date.now() ? Math.max(0, total - completed) : 0;
  return { ...rest, progress: { started: Math.min(started, total), completed: Math.min(completed, total), overdue, total } };
};
export function getLecturerAssignments(): LecturerAssignment[] {
  requireStaff();
  return storedAssignments().map(toAssignment);
}
export function saveLecturerAssignment(req: SaveLecturerAssignmentRequest): LecturerAssignment {
  requireStaff();
  if (!req.title.trim()) throw new Error("Add a title for the assignment.");
  classById(req.classId);
  if (!req.dueAt) throw new Error("Choose a due date and time.");
  if (new Date(req.dueAt) < new Date(req.releaseAt)) throw new Error("The due date must be after the release date.");
  const all = storedAssignments();
  const prev = all.find((a) => a.id === req.id);
  const rec: StoredAssignment = { id: prev?.id ?? newId(), classId: req.classId, title: req.title.trim(), instructions: req.instructions, unitId: req.unitId, caseIds: req.caseIds, statutes: req.statutes, readingList: req.readingList, ...(req.pastPaperId ? { pastPaperId: req.pastPaperId } : {}), dueAt: req.dueAt, releaseAt: req.releaseAt, latePolicy: req.latePolicy, status: req.status, ...(prev?.nudgedAt ? { nudgedAt: prev.nudgedAt } : {}), createdAt: prev?.createdAt ?? new Date().toISOString(), started: prev?.started ?? 0, completed: prev?.completed ?? 0 };
  save("lec.assignments", prev ? all.map((a) => (a.id === rec.id ? rec : a)) : [rec, ...all]);
  return toAssignment(rec);
}
export function deleteLecturerAssignment(id: string): void {
  requireStaff();
  save("lec.assignments", storedAssignments().filter((a) => a.id !== id));
}
export function duplicateLecturerAssignment(id: string): LecturerAssignment {
  requireStaff();
  const src = storedAssignments().find((a) => a.id === id);
  if (!src) throw new Error("Assignment not found.");
  const copyRec: StoredAssignment = { ...src, id: newId(), title: `${src.title} (copy)`, status: "draft", started: 0, completed: 0, createdAt: new Date().toISOString(), dueAt: new Date(new Date(src.dueAt).getTime() + 7 * DAY).toISOString(), releaseAt: new Date(new Date(src.releaseAt).getTime() + 7 * DAY).toISOString() };
  delete copyRec.nudgedAt;
  save("lec.assignments", [copyRec, ...storedAssignments()]);
  return toAssignment(copyRec);
}
/** Sends a reminder to students who have not finished. Returns how many would be notified. */
export function nudgeAssignment(id: string): { notified: number } {
  requireStaff();
  const all = storedAssignments();
  const a = all.find((x) => x.id === id);
  if (!a) throw new Error("Assignment not found.");
  if (a.status !== "published") throw new Error("Publish the assignment before sending a reminder.");
  const total = classById(a.classId).students.filter((s) => s.status === "active").length;
  const notified = Math.max(0, total - a.completed);
  save("lec.assignments", all.map((x) => (x.id === id ? { ...x, nudgedAt: new Date().toISOString() } : x)));
  logAudit(who(), "assignment.nudge", a.title, `Reminder sent to ${notified} students.`);
  return { notified };
}

// ---- Exams ----------------------------------------------------------------------------------
const seedExams = (): LecturerExam[] => [
  { id: "le1", classId: "c1", title: "Contract mid-semester CAT", durationMins: 90, paperIds: ["p1", "p6"], custom: [{ id: "x1", text: "Distinguish a gratuitous promise from a contract supported by consideration.", marks: 10 }], totalMarks: 50, status: "released", releasedAt: iso(-8), scores: [22, 28, 31, 35, 36, 38, 39, 40, 41, 41, 42, 43, 44, 45, 46, 33, 29, 37, 40, 34, 26, 47] },
  { id: "le2", classId: "c2", title: "Civil litigation clinic paper", durationMins: 120, paperIds: ["p2", "p8"], custom: [], totalMarks: 50, status: "draft", scores: [] },
];
const exams = () => load<LecturerExam[]>("lec.exams", seedExams());
const marksFor = (paperIds: string[], custom: { marks: number }[]) => {
  const papers = study.getPastPapers();
  return paperIds.reduce((n, id) => n + (papers.find((p) => p.id === id)?.marks ?? 0), 0) + custom.reduce((n, c) => n + c.marks, 0);
};
export const getExams = (): LecturerExam[] => (requireStaff(), exams());
export function saveExam(req: SaveExamRequest): LecturerExam {
  requireStaff();
  if (!req.title.trim()) throw new Error("Name the exam.");
  if (req.durationMins < 10 || req.durationMins > 300) throw new Error("Duration must be between 10 and 300 minutes.");
  if (!req.paperIds.length && !req.custom.length) throw new Error("Add at least one question.");
  if (req.custom.some((c) => !c.text.trim() || c.marks < 1)) throw new Error("Each custom question needs text and at least 1 mark.");
  classById(req.classId);
  const all = exams();
  const prev = all.find((e) => e.id === req.id);
  if (prev && prev.status !== "draft") throw new Error("A released exam can no longer be edited.");
  const rec: LecturerExam = { id: prev?.id ?? newId(), classId: req.classId, title: req.title.trim(), durationMins: req.durationMins, paperIds: req.paperIds, custom: req.custom, totalMarks: marksFor(req.paperIds, req.custom), status: "draft", scores: [] };
  save("lec.exams", prev ? all.map((e) => (e.id === rec.id ? rec : e)) : [rec, ...all]);
  return rec;
}
export function releaseExam(id: string): LecturerExam {
  requireStaff();
  const all = exams();
  const e = all.find((x) => x.id === id);
  if (!e) throw new Error("Exam not found.");
  if (e.status !== "draft") throw new Error("This exam is already released.");
  const rel = { ...e, status: "released" as const, releasedAt: new Date().toISOString() };
  save("lec.exams", all.map((x) => (x.id === id ? rel : x)));
  logAudit(who(), "exam.release", e.title, "Exam released to class.");
  return rel;
}
export function deleteExam(id: string): void {
  requireStaff();
  save("lec.exams", exams().filter((e) => e.id !== id));
}

// ---- Marking queue ---------------------------------------------------------------------------
const seedSubs = (): MarkingSubmission[] => [
  { id: "ms1", classId: "c1", studentLabel: "Achieng Otieno", kind: "irac", prompt: "Past consideration and a promise to pay", answer: "Issue: whether a later promise to pay is enforceable. Rule: past consideration is no consideration (Roscorla v Thomas). Application: the repairs were complete before the promise. Conclusion: not enforceable.", aiMark: 14, maxMark: 20, aiComment: "Clear issue and rule. Missing the Lampleigh v Brathwait exception.", submittedAt: iso(-1) },
  { id: "ms2", classId: "c1", studentLabel: "Student 06", kind: "irac", prompt: "Benefit to a third party", answer: "The third party can sue because the contract was for her benefit. Dunlop v Selfridge says so.", aiMark: 8, maxMark: 20, aiComment: "Misstates Dunlop: it supports the privity rule, not an exception. Weak application.", submittedAt: iso(-1) },
  { id: "ms3", classId: "c1", studentLabel: "Brian Kiptoo", kind: "moot", prompt: "Moot: Carlill-style advertisement for a Nairobi retailer", answer: "May it please the court. The advertisement was a unilateral offer accepted by performance...", aiMark: 31, maxMark: 40, aiComment: "Strong structure and authorities. Rebuttal was brief.", submittedAt: iso(-2) },
  { id: "ms4", classId: "c2", studentLabel: "Cynthia Wanjiru", kind: "irac", prompt: "Interlocutory injunction against a sale", answer: "Applicant must show a prima facie case, irreparable injury, and balance of convenience (Giella). Mrao clarified a prima facie case. Injury here is compensable in damages, so injunction fails.", aiMark: 15, maxMark: 20, aiComment: "Good use of Giella and Mrao. Compensability point needs a source.", submittedAt: iso(-3) },
  { id: "ms5", classId: "c2", studentLabel: "Student 06", kind: "irac", prompt: "Pleading a constitutional petition", answer: "Petition must be pleaded with precision (Anarita Karimi Njeru). State the article and the manner of infringement.", aiMark: 17, maxMark: 20, aiComment: "Accurate rule and application.", submittedAt: iso(-4), lecturerMark: 18, lecturerComment: "Good. Add the remedy sought.", markedAt: iso(-3) },
  { id: "ms6", classId: "c1", studentLabel: "David Mutua", kind: "irac", prompt: "Past consideration and a promise to pay", answer: "The promise was made after the work so it is past consideration and void.", aiMark: 10, maxMark: 20, aiComment: "Correct conclusion but no authority cited.", submittedAt: iso(0) },
];
const subs = () => load<MarkingSubmission[]>("lec.subs", seedSubs());
export const getSubmissions = (): MarkingSubmission[] => (requireStaff(), subs());
export function markSubmission(id: string, req: MarkSubmissionRequest): MarkingSubmission {
  requireStaff();
  const all = subs();
  const s = all.find((x) => x.id === id);
  if (!s) throw new Error("Submission not found.");
  if (!Number.isFinite(req.mark) || req.mark < 0 || req.mark > s.maxMark) throw new Error(`Enter a mark between 0 and ${s.maxMark}.`);
  const done: MarkingSubmission = { ...s, lecturerMark: req.mark, lecturerComment: req.comment, markedAt: new Date().toISOString() };
  save("lec.subs", all.map((x) => (x.id === id ? done : x)));
  logAudit(who(), "marking.mark", s.prompt, `${s.studentLabel}: ${req.mark}/${s.maxMark} (AI estimate ${s.aiMark}).`);
  return done;
}

// ---- Insights --------------------------------------------------------------------------------
export function getClassInsights(classId: string, rangeDays: number): ClassInsights {
  requireStaff();
  const list = classes().filter((c) => classId === "all" || c.id === classId);
  if (!list.length) throw new Error("That class no longer exists.");
  const students = list.flatMap((c) => c.students);
  const factor = rangeDays === 7 ? 0.35 : rangeDays === 30 ? 1 : 2.4;
  const units = new Set(list.map((c) => c.unitId));
  const T = [
    { topic: "Past consideration", unitId: "contract", masteryPct: 42 },
    { topic: "Privity and third parties", unitId: "contract", masteryPct: 48 },
    { topic: "Offer and acceptance", unitId: "contract", masteryPct: 71 },
    { topic: "Giella: irreparable injury", unitId: "civil-litigation", masteryPct: 53 },
    { topic: "Mrao: prima facie case", unitId: "civil-litigation", masteryPct: 66 },
  ].filter((t) => units.has(t.unitId));
  const points = rangeDays === 7 ? 7 : rangeDays === 30 ? 10 : 13;
  const total = students.length;
  return {
    classId,
    rangeDays,
    studentsActive: students.filter((s) => Date.now() - new Date(s.lastActiveAt).getTime() < rangeDays * DAY).length,
    studentsTotal: total,
    topics: T,
    missedQuestions: [
      { question: "Is a promise made after the work was done enforceable?", missRate: 58, attempts: Math.round(40 * factor) },
      { question: "Can a non-party enforce a contract made for their benefit?", missRate: 52, attempts: Math.round(34 * factor) },
      { question: "What must an applicant show for an interlocutory injunction?", missRate: 44, attempts: Math.round(28 * factor) },
    ].filter((q) => (q.question.includes("injunction") ? units.has("civil-litigation") : units.has("contract"))),
    wrongAuthorities: [
      { authority: "Dunlop v Selfridge (as authority that third parties can sue)", correct: "Dunlop supports the privity rule against third-party enforcement.", count: Math.round(11 * factor) },
      { authority: "Carlill v Carbolic Smoke Ball (as a bilateral contract)", correct: "Carlill is a unilateral offer accepted by performance.", count: Math.round(7 * factor) },
    ].filter((w) => units.has("contract") || !w.authority.includes("Dunlop")),
    corpusGaps: study.getAnalytics().unanswered.slice(0, 5),
    engagement: Array.from({ length: points }, (_, i) => ({ day: new Date(Date.now() - (points - 1 - i) * (rangeDays / points) * DAY).toISOString().slice(5, 10), active: Math.max(1, Math.round(total * (0.35 + 0.4 * Math.abs(Math.sin(i * 1.3 + list.length))))) })),
  };
}

// ---- Content review --------------------------------------------------------------------------
export const getBriefReviews = (): BriefReview[] => (requireStaff(), load<BriefReview[]>("lec.briefReviews", []));
export function reviewBrief(briefId: string, req: ReviewBriefRequest): BriefReview {
  requireStaff();
  if (req.status !== "approved" && !req.note.trim()) throw new Error("Add a note so the editor knows what to fix.");
  const all = getBriefReviews();
  const prev = all.find((r) => r.briefId === briefId);
  const entry = { at: new Date().toISOString(), by: who(), status: req.status, note: req.note.trim() };
  const rec: BriefReview = { briefId, status: req.status, history: [entry, ...(prev?.history ?? [])] };
  save("lec.briefReviews", prev ? all.map((r) => (r.briefId === briefId ? rec : r)) : [rec, ...all]);
  study.endorseBrief(briefId, req.status === "approved");
  return rec;
}
const seedMaterials = (): LecturerMaterial[] => [{ id: "m1", classId: "c1", title: "Week 5 lecture notes: Privity.pdf", uploadedAt: iso(-6), status: "uploaded" }];
export const getMaterials = (): LecturerMaterial[] => (requireStaff(), load<LecturerMaterial[]>("lec.materials", seedMaterials()));
export function addMaterial(classId: string, title: string): LecturerMaterial {
  requireStaff();
  if (!title.trim()) throw new Error("Name the material.");
  const m: LecturerMaterial = { id: newId(), classId, title: title.trim(), uploadedAt: new Date().toISOString(), status: "uploaded" };
  save("lec.materials", [m, ...getMaterials()]);
  return m;
}
export function sendMaterialToAdmin(id: string): LecturerMaterial {
  requireStaff();
  const all = getMaterials();
  const m = all.find((x) => x.id === id);
  if (!m) throw new Error("Material not found.");
  const next: LecturerMaterial = { ...m, status: "sent_to_admin" };
  save("lec.materials", all.map((x) => (x.id === id ? next : x)));
  logAudit(who(), "material.submit", m.title, "Sent to admin for corpus review. Nothing is added to the corpus until an admin approves it.");
  return next;
}

// ---- Announcements ---------------------------------------------------------------------------
const seedAnnouncements = (): Announcement[] => [{ id: "an1", classId: "c1", title: "CAT moved to Friday", body: "The contract CAT is now on Friday 9am, Room LT4. Revise consideration and privity.", createdAt: iso(-3), pinned: true }];
export const getAnnouncements = (): Announcement[] => (requireStaff(), load<Announcement[]>("lec.announcements", seedAnnouncements()));
export function createAnnouncement(req: CreateAnnouncementRequest): Announcement {
  requireStaff();
  if (!req.title.trim() || !req.body.trim()) throw new Error("Add a title and a message.");
  classById(req.classId);
  const a: Announcement = { id: newId(), classId: req.classId, title: req.title.trim(), body: req.body.trim(), createdAt: new Date().toISOString(), pinned: req.pinned };
  save("lec.announcements", [a, ...getAnnouncements()]);
  return a;
}
export function deleteAnnouncement(id: string): void {
  requireStaff();
  save("lec.announcements", getAnnouncements().filter((a) => a.id !== id));
}

// ---- Settings, overview, export ---------------------------------------------------------------
const defaultSettings = (): LecturerSettings => ({ displayName: currentUser()?.fullName ?? "Lecturer", title: "Lecturer", notifyFlags: true, notifySubmissions: true, notifyWeeklyDigest: false, defaultShareStudentData: false });
export const getLecturerSettings = (): LecturerSettings => (requireStaff(), load<LecturerSettings>("lec.settings", defaultSettings()));
export function saveLecturerSettings(s: LecturerSettings): LecturerSettings {
  requireStaff();
  if (!s.displayName.trim()) throw new Error("Display name can't be empty.");
  return save("lec.settings", s);
}
export function getLecturerOverview(): LecturerOverview {
  requireStaff();
  const cl = classes().filter((c) => !c.archived);
  const awaiting = subs().filter((s) => s.lecturerMark === undefined).length;
  const assignments = getLecturerAssignments();
  const overdue = assignments.filter((a) => a.progress.overdue > 0 && a.latePolicy !== "open");
  const openFlags = getFlagList().filter((f) => f.status === "open").length;
  const gaps = study.getAnalytics().unanswered.length;
  const pending = Math.max(0, 4 - getBriefReviews().length);
  return {
    classes: cl.length,
    students: cl.reduce((n, c) => n + c.students.length, 0),
    awaitingMarking: awaiting,
    openFlags,
    needsAttention: [
      ...(awaiting ? [{ kind: "marking" as const, text: `${awaiting} answers awaiting your mark`, tab: "marking" }] : []),
      ...overdue.map((a) => ({ kind: "overdue" as const, text: `${a.progress.overdue} students overdue on “${a.title}”`, tab: "assignments" })),
      ...(gaps ? [{ kind: "gap" as const, text: `${gaps} questions the corpus could not answer`, tab: "insights" }] : []),
      ...(pending ? [{ kind: "review" as const, text: `${pending} briefs have no review yet`, tab: "review" }] : []),
    ],
    recent: [
      { at: iso(-0.2), text: "Student 06 submitted an IRAC answer for Benefit to a third party." },
      { at: iso(-1), text: "9 of 22 students completed Week 6: Consideration and privity." },
      { at: iso(-2), text: "Brian Kiptoo submitted a moot for marking." },
    ],
  };
}
export function exportMarksCsv(classId: string): string {
  requireStaff();
  const esc = (v: string | number | undefined) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const rows = subs().filter((s) => classId === "all" || s.classId === classId);
  const head = ["Student", "Type", "Task", "AI estimate", "Lecturer mark", "Out of", "Comment"].join(",");
  return [head, ...rows.map((s) => [s.studentLabel, s.kind, s.prompt, s.aiMark, s.lecturerMark ?? "", s.maxMark, s.lecturerComment ?? ""].map(esc).join(","))].join("\n");
}
