import type {
  AdminUser,
  CitationGraphData,
  CitationGraphLink,
  CitationGraphNode,
  CreateAssignmentRequest,
  CreateFlashcardRequest,
  EvalRun,
  EvalTestResult,
  FlashcardItem,
  FlashcardRating,
  GroupAssignment,
  IracComponent,
  IracReviewRequest,
  IracReviewResponse,
  LecturerAnalytics,
  GroupCard,
  GroupMootSeat,
  EvalHistoryPoint,
  AuditEntry,
  Institution,
  InviteUserRequest,
  UsageSettings,
  MootProblem,
  MootScoreItem,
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
  SourceCitation,
  StudyDataExport,
  StudyGroup,
  SyncLogEntry,
  UsageCostMetrics,
  UserRole,
} from "@/types/api";
import {
  briefs,
  graphEdges,
  graphNodes,
  pastPapers,
  quizQuestions,
  sourceMap,
  sources,
  topics,
  unitList,
  unitName,
} from "./corpus";
import {
  applyReview,
  briefsWithReview,
  buildAnswer,
  copy,
  currentUser,
  getEndorsements,
  getFlagList,
  newId,
  requireAdmin,
  requireStaff,
  requireUser,
  resetMockState,
  setEndorsement,
  updateUser,
} from "./legalData";
import { logAudit, getAuditLog as readAudit } from "./audit";
import { clearAll, load, remove, save } from "./store";

const DAY = 86_400_000;
const isoDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

// ---- Citation graph ---------------------------------------------------------------------------
export function getCitationGraph(nodeId: string): CitationGraphData {
  requireUser();
  const center = graphNodes.find((n) => n.id === nodeId);
  if (!center) throw new Error("This authority is not in the demo graph.");
  const link = (id: string, relation: CitationGraphLink["relation"]): CitationGraphLink[] => {
    const node = graphNodes.find((n) => n.id === id);
    return node ? [{ node: copy(node), relation }] : [];
  };
  return {
    center: copy(center),
    authorities: graphEdges.filter((e) => e.from === nodeId).flatMap((e) => link(e.to, e.relation)),
    citedBy: graphEdges.filter((e) => e.to === nodeId).flatMap((e) => link(e.from, e.relation)),
    allNodes: graphNodes.map((n) => ({ id: n.id, label: n.label })),
  };
}
export const graphNodeFor = (id: string): CitationGraphNode | undefined =>
  graphNodes.find((n) => n.id === id);

// ---- Saved library: notes, bookmarks, offline ------------------------------------------------
const targetLabel = (id: string) =>
  sourceMap.get(id)?.title ?? graphNodes.find((n) => n.id === id)?.label ?? id;
export function getSavedLibrary(): SavedLibrary {
  requireUser();
  const ids = load<string[]>("bookmarks", []);
  return {
    notes: load<SavedNote[]>("notes", []),
    bookmarks: applyReview(ids.flatMap((id) => (sourceMap.get(id) ? [sourceMap.get(id) as SourceCitation] : []))),
    offlineSources: load<string[]>("offlineSources", []),
    packs: load<OfflinePack[]>("packs", []),
  };
}
function toggle(key: string, id: string) {
  const list = load<string[]>(key, []);
  const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  save(key, next);
  return next;
}
export const toggleBookmark = (id: string) => (requireUser(), toggle("bookmarks", id));
export const toggleOfflineSource = (id: string) => (requireUser(), toggle("offlineSources", id));
export function addNote(targetId: string, body: string): SavedNote {
  requireUser();
  if (!body.trim()) throw new Error("Write something before saving the note.");
  const note: SavedNote = {
    id: newId(),
    targetId,
    targetLabel: targetLabel(targetId),
    body: body.trim(),
    createdAt: new Date().toISOString(),
  };
  save("notes", [note, ...load<SavedNote[]>("notes", [])]);
  return note;
}
export function deleteNote(id: string) {
  requireUser();
  save("notes", load<SavedNote[]>("notes", []).filter((n) => n.id !== id));
}
export function downloadOfflinePack(unitId: string): OfflinePack {
  requireUser();
  const unit = unitList.find((u) => u.id === unitId);
  if (!unit) throw new Error("Unit not found.");
  const payload = {
    unit,
    briefs: briefsWithReview().filter((x) => x.unitId === unitId),
    sources: applyReview(sources.filter((x) => x.unitId === unitId)),
  };
  save(`pack.${unitId}`, payload);
  const pack: OfflinePack = {
    unitId,
    name: unit.name,
    briefCount: payload.briefs.length,
    sizeKb: Math.max(1, Math.round((JSON.stringify(payload).length / 1024) * 10) / 10),
    savedAt: new Date().toISOString(),
  };
  save("packs", [pack, ...load<OfflinePack[]>("packs", []).filter((p) => p.unitId !== unitId)]);
  return pack;
}
export function removeOfflinePack(unitId: string) {
  requireUser();
  remove(`pack.${unitId}`);
  save("packs", load<OfflinePack[]>("packs", []).filter((p) => p.unitId !== unitId));
}

// ---- Activity (streaks) -----------------------------------------------------------------------
function touchActivity() {
  const days = load<string[]>("activity", [1, 2, 3, 4, 5, 6].map((d) => isoDay(Date.now() - d * DAY)));
  const today = isoDay();
  if (!days.includes(today)) save("activity", [today, ...days]);
}

// ---- Quizzes ----------------------------------------------------------------------------------
interface QuizLogEntry {
  questionId: string;
  unitId: string;
  correct: boolean;
  at: string;
}
export function getQuiz(unitId: string): QuizQuestion[] {
  requireUser();
  return quizQuestions
    .filter((q) => unitId === "all" || q.unitId === unitId)
    .map(({ key: _key, ...q }) => copy(q));
}
export function submitQuiz(req: QuizSubmissionRequest): QuizSubmissionResult {
  requireUser();
  const q = quizQuestions.find((x) => x.id === req.questionId);
  if (!q) throw new Error("Question not found.");
  let correct = false;
  if (q.type === "mcq") correct = req.optionId === q.key.correct;
  else {
    const text = (req.answerText ?? "").toLowerCase();
    const points = q.key.keyPoints ?? [];
    correct = points.length > 0 && points.filter((p) => text.includes(p)).length >= Math.ceil(points.length / 2) && text.length > 10;
  }
  const log = load<QuizLogEntry[]>("quizLog", []);
  log.push({ questionId: q.id, unitId: q.unitId, correct, at: new Date().toISOString() });
  save("quizLog", log);
  touchActivity();
  const source = applyReview([sourceMap.get(q.sourceId) as SourceCitation])[0] as SourceCitation;
  return {
    questionId: q.id,
    correct,
    explanation: q.key.explanation,
    expected: q.key.expected,
    source,
  };
}

// ---- Past papers & IRAC marker ----------------------------------------------------------------
export const getPastPapers = (): PastPaperQuestion[] => (
  requireUser(), pastPapers.map(({ key: _k, ...p }) => copy(p))
);
export function reviewIrac(req: IracReviewRequest): IracReviewResponse {
  requireUser();
  const text = req.answer.toLowerCase();
  if (text.trim().length < 40) throw new Error("Write at least a few sentences before asking for marking.");
  const paper = pastPapers.find((p) => p.id === req.paperId);
  const key = paper?.key;
  const topic = topics.find((t) => t.re.test(`${req.questionText} ${req.answer}`));
  const authorities = key?.authorities ?? (topic?.sourceIds.map((id) => ({ sourceId: id, terms: [(sourceMap.get(id)?.shortLabel ?? id).toLowerCase().split(" ")[0] ?? id] })) ?? []);
  const has = (re: RegExp) => re.test(text);
  const matched = authorities.filter((a) => a.terms.some((t) => text.includes(t.toLowerCase())));
  const missed = authorities.filter((a) => !matched.includes(a));
  const lenBonus = Math.min(1, text.length / 700);
  const comp = (
    k: IracComponent["key"],
    label: string,
    max: number,
    ok: number,
    good: string,
    bad: string,
  ): IracComponent => {
    const score = Math.round(max * Math.min(1, ok));
    return { key: k, label, max, score, met: score >= max * 0.6, feedback: score >= max * 0.6 ? good : bad };
  };
  const issue = comp("issue", "Issue", 5, (has(/\b(issue|whether|question is)\b/) ? 0.8 : 0.2) + 0.2 * lenBonus,
    "You framed the question the problem raises.", "State the legal issue explicitly, for example 'The issue is whether…'.");
  const ruleRatio = authorities.length ? matched.length / authorities.length : 0.4;
  const rule = comp("rule", "Rule", 8, ruleRatio * 0.85 + (has(/\b(section|article|act|held|rule)\b/) ? 0.15 : 0),
    "You stated the governing rule and referred to authority.", "State the rule from statute and case law with the authority named.");
  const application = comp("application", "Application", 8, (has(/\b(in the present case|here|on these facts|applying|in this case|the facts)\b/) ? 0.6 : 0.15) + 0.4 * lenBonus,
    "You connected the rule to the facts of the problem.", "Apply the rule to the specific facts rather than restating the law.");
  const conclusion = comp("conclusion", "Conclusion", 4, has(/\b(therefore|in conclusion|accordingly|thus|i advise|likely)\b/) ? 1 : 0.2,
    "You reached a clear conclusion.", "End with a clear conclusion that follows from your application.");
  const components = [issue, rule, application, conclusion];
  const score = components.reduce((n, c) => n + c.score, 0);
  const outOf = components.reduce((n, c) => n + c.max, 0);
  const pct = score / outOf;
  const band = pct >= 0.8 ? "A — Distinction" : pct >= 0.65 ? "B — Merit" : pct >= 0.5 ? "C — Pass" : "D — Needs work";
  return {
    band,
    score,
    outOf,
    components,
    missedAuthorities: applyReview(missed.flatMap((m) => (sourceMap.get(m.sourceId) ? [sourceMap.get(m.sourceId) as SourceCitation] : []))),
    modelOutline: key?.outline ?? topic?.application.split(". ").map((x) => x.trim()).filter(Boolean) ?? ["Identify the issue.", "State the rule with authority.", "Apply it to the facts.", "Conclude."],
  };
}

// ---- Flashcards & progress --------------------------------------------------------------------
function seedCards(): FlashcardItem[] {
  return sources.map((s, i) => ({
    id: `card-${s.id}`,
    unitId: s.unitId ?? "contract",
    front: s.type === "case" ? s.title : (s.principle ?? s.title),
    back: { ratio: s.ratio ?? s.excerpt, ...(s.section ? { section: s.section } : {}), citation: `${s.title}, ${s.citation}` },
    sourceId: s.id,
    dueAt: new Date(Date.now() + (i < 8 ? -1 : i - 6) * DAY).toISOString(),
    intervalDays: 0,
  }));
}
const cards = () => load<FlashcardItem[]>("flashcards", seedCards());
export const getFlashcards = (): FlashcardItem[] => (requireUser(), cards().sort((a, b) => a.dueAt.localeCompare(b.dueAt)));
const INTERVAL: Record<FlashcardRating, number> = { again: 0, hard: 2, good: 4, easy: 7 };
export function rateFlashcard(id: string, rating: FlashcardRating): FlashcardItem {
  requireUser();
  const all = cards();
  const card = all.find((c) => c.id === id);
  if (!card) throw new Error("Flashcard not found.");
  const days = INTERVAL[rating];
  card.intervalDays = days;
  card.dueAt = new Date(Date.now() + (days === 0 ? 10 * 60_000 : days * DAY)).toISOString();
  save("flashcards", all);
  touchActivity();
  return copy(card);
}
export function createFlashcard(req: CreateFlashcardRequest): FlashcardItem {
  requireUser();
  if (!req.front.trim() || !req.ratio.trim()) throw new Error("Add a front and a ratio to create a card.");
  const card: FlashcardItem = {
    id: newId(),
    unitId: req.unitId,
    front: req.front.trim(),
    back: { ratio: req.ratio.trim(), ...(req.section ? { section: req.section } : {}), citation: req.citation.trim() || "Your own note" },
    custom: true,
    dueAt: new Date().toISOString(),
    intervalDays: 0,
  };
  save("flashcards", [card, ...cards()]);
  return card;
}
export function createFlashcardsFromMessage(messageId: string): { created: number } {
  requireUser();
  const session = load<{ messages: { id: string; sources?: SourceCitation[] }[] }[]>("sessions", []).find((s) => s.messages.some((m) => m.id === messageId));
  const msg = session?.messages.find((m) => m.id === messageId);
  if (!msg?.sources?.length) throw new Error("There are no verified sources in this answer to turn into flashcards.");
  const all = cards();
  let created = 0;
  for (const s of msg.sources) {
    if (all.some((c) => c.sourceId === s.id)) continue;
    all.unshift({ id: `card-${s.id}`, unitId: s.unitId ?? "contract", front: s.type === "case" ? s.title : (s.principle ?? s.title), back: { ratio: s.ratio ?? s.excerpt, ...(s.section ? { section: s.section } : {}), citation: `${s.title}, ${s.citation}` }, sourceId: s.id, dueAt: new Date().toISOString(), intervalDays: 0 });
    created++;
  }
  save("flashcards", all);
  return { created };
}
export function createFlashcardsFromBrief(briefId: string): { created: number } {
  requireUser();
  const s = sourceMap.get(briefId);
  const brief = briefs.find((x) => x.id === briefId);
  if (!brief) throw new Error("Brief not found.");
  const all = cards();
  const id = `card-${briefId}`;
  if (all.some((c) => c.id === id)) return { created: 0 };
  all.unshift({ id, unitId: brief.unitId, front: brief.caseName, back: { ratio: brief.ratioDecidendi, ...(s?.section ? { section: s.section } : {}), citation: `${brief.caseName} ${brief.citation}` }, sourceId: briefId, dueAt: new Date().toISOString(), intervalDays: 0 });
  save("flashcards", all);
  return { created: 1 };
}
const SEED_MASTERY: Record<string, number> = { contract: 72, constitutional: 64, torts: 48, criminal: 55, "civil-litigation": 41 };
export function getProgress(): RevisionProgressSummary {
  requireUser();
  const log = load<QuizLogEntry[]>("quizLog", []);
  const days = new Set(load<string[]>("activity", [1, 2, 3, 4, 5, 6].map((d) => isoDay(Date.now() - d * DAY))));
  let streak = 0;
  let cursor = days.has(isoDay()) ? Date.now() : Date.now() - DAY;
  while (days.has(isoDay(cursor))) {
    streak++;
    cursor -= DAY;
  }
  const units = unitList.map((u) => {
    const mine = log.filter((l) => l.unitId === u.id);
    const base = SEED_MASTERY[u.id] ?? 50;
    const acc = mine.length ? (mine.filter((l) => l.correct).length / mine.length) * 100 : base;
    const mastery = Math.round(mine.length ? base * 0.4 + acc * 0.6 : base);
    return { unitId: u.id, name: u.name, mastery, weak: mastery < 55 };
  });
  return {
    casesStudied: 12 + load<string[]>("studied", []).length,
    quizAccuracy: log.length ? Math.round((log.filter((l) => l.correct).length / log.length) * 100) : 78,
    streakDays: streak,
    dueFlashcards: cards().filter((c) => new Date(c.dueAt).getTime() <= Date.now()).length,
    units,
  };
}
export function markStudied(briefId: string) {
  const list = load<string[]>("studied", []);
  if (!list.includes(briefId)) save("studied", [...list, briefId]);
  touchActivity();
}

// ---- Study groups -----------------------------------------------------------------------------
function seedGroups(): StudyGroup[] {
  return [
    {
      id: "g1", name: "UoN LLB 3 Contract Circle", unitId: "contract", inviteCode: "ONUS-K7Q2",
      members: [{ id: "me", name: "You", role: "owner" }, { id: "m2", name: "Brian Odhiambo", role: "member" }, { id: "m3", name: "Achieng Atieno", role: "member" }],
      reading: [
        { id: "r1", title: "Carlill v Carbolic Smoke Ball Co: read the brief", doneBy: ["m2", "m3"] },
        { id: "r2", title: "Consideration: Currie v Misa and Roscorla v Thomas", doneBy: ["m3"] },
        { id: "r3", title: "Privity: Dunlop v Selfridge", doneBy: [] },
      ],
      sharedBriefIds: ["carlill", "dunlop"],
      notes: [{ id: "n1", author: "Achieng Atieno", briefId: "carlill", text: "Exam tip: always separate 'offer' from 'invitation to treat' before discussing acceptance." }],
      messages: [{ id: "m1", author: "Brian Odhiambo", text: "Which authority do we cite for past consideration?", sourceId: "roscorla", createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString() }],
      deck: [
        { id: "c1", authorId: "m3", front: "What are the elements of a valid simple contract?", back: "Offer, acceptance, consideration, intention to create legal relations and capacity.", gotBy: ["m3"], missedBy: ["m2"] },
        { id: "c2", authorId: "m2", front: "Carlill v Carbolic Smoke Ball: why was the advert an offer and not an invitation to treat?", back: "It was a unilateral offer to the world, backed by a deposit that showed serious intent, and accepted by performing its conditions.", gotBy: ["m2"], missedBy: ["m3"] },
        { id: "c3", authorId: "m3", front: "Roscorla v Thomas: can past consideration support a promise?", back: "No. Past consideration is not good consideration. (English authority, persuasive in Kenya.)", gotBy: [], missedBy: ["m2", "m3"] },
        { id: "c4", authorId: "m2", front: "Dunlop v Selfridge: what rule does it state?", back: "Privity of contract: only a party to a contract can sue on it.", gotBy: ["m3"], missedBy: [] },
      ],
      moots: [],
    },
  ];
}
const joinable: StudyGroup = {
  id: "g2", name: "KSL ATP Litigation Squad", unitId: "civil-litigation", inviteCode: "ONUS-L3X9",
  members: [{ id: "m5", name: "Mercy Chebet", role: "owner" }, { id: "m6", name: "Kevin Mutua", role: "member" }],
  reading: [{ id: "r1", title: "Giella and Mrao: injunction principles", doneBy: ["m5"] }, { id: "r2", title: "Order 40 CPR", doneBy: [] }],
  sharedBriefIds: ["giella", "mrao"], notes: [], messages: [], deck: [], moots: [],
};
const groupList = () => load<StudyGroup[]>("groups", seedGroups());
function viewGroup(g: StudyGroup): StudyGroup {
  const name = currentUser()?.fullName ?? "You";
  const c = copy(g);
  c.members = c.members.map((m) => (m.id === "me" ? { ...m, name } : m));
  c.messages = c.messages.map((m) => (m.author === "me" ? { ...m, author: name } : m));
  c.notes = c.notes.map((m) => (m.author === "me" ? { ...m, author: name } : m));
  c.deck = c.deck ?? [];
  c.moots = c.moots ?? [];
  return c;
}
export const getGroups = () => (requireUser(), groupList().map(viewGroup));
export function createGroup(name: string, unitId: string): StudyGroup {
  requireUser();
  if (!name.trim()) throw new Error("Give your study group a name.");
  const code = `ONUS-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const g: StudyGroup = { id: newId(), name: name.trim(), unitId, inviteCode: code, members: [{ id: "me", name: "You", role: "owner" }], reading: [], sharedBriefIds: [], notes: [], messages: [], deck: [], moots: [] };
  save("groups", [g, ...groupList()]);
  return viewGroup(g);
}
export function joinGroup(code: string): StudyGroup {
  requireUser();
  const all = groupList();
  const clean = code.trim().toUpperCase();
  const existing = all.find((g) => g.inviteCode === clean);
  if (existing) return viewGroup(existing);
  if (clean !== joinable.inviteCode) throw new Error("No study group matches that invite code. Try ONUS-L3X9 in this demo.");
  const g = copy(joinable);
  g.members.push({ id: "me", name: "You", role: "member" });
  save("groups", [g, ...all]);
  return viewGroup(g);
}
function mutateGroup(id: string, fn: (g: StudyGroup) => void) {
  requireUser();
  const all = groupList();
  const g = all.find((x) => x.id === id);
  if (!g) throw new Error("Study group not found.");
  fn(g);
  save("groups", all);
  return viewGroup(g);
}
export const toggleGroupReading = (gid: string, rid: string) =>
  mutateGroup(gid, (g) => {
    const r = g.reading.find((x) => x.id === rid);
    if (r) r.doneBy = r.doneBy.includes("me") ? r.doneBy.filter((x) => x !== "me") : [...r.doneBy, "me"];
  });
export const addGroupReading = (gid: string, title: string) =>
  mutateGroup(gid, (g) => {
    if (title.trim()) g.reading.push({ id: newId(), title: title.trim(), doneBy: [] });
  });
export const addGroupNote = (gid: string, text: string, briefId?: string) =>
  mutateGroup(gid, (g) => {
    if (!text.trim()) throw new Error("Write a note first.");
    g.notes.unshift({ id: newId(), author: "me", text: text.trim(), ...(briefId ? { briefId } : {}) });
    if (briefId && !g.sharedBriefIds.includes(briefId)) g.sharedBriefIds.push(briefId);
  });
export const postGroupMessage = (gid: string, text: string, sourceId?: string) =>
  mutateGroup(gid, (g) => {
    if (!text.trim() && !sourceId) throw new Error("Write a message or attach a source.");
    g.messages.push({ id: newId(), author: "me", text: text.trim(), createdAt: new Date().toISOString(), ...(sourceId ? { sourceId } : {}) });
  });
export function leaveGroup(gid: string) {
  requireUser();
  const all = groupList();
  const g = all.find((x) => x.id === gid);
  if (!g) throw new Error("Study group not found.");
  const mine = g.members.find((m) => m.id === "me");
  if (mine?.role === "owner" && g.members.length > 1) {
    throw new Error("Transfer ownership to another member before you leave the group.");
  }
  g.members = g.members.filter((m) => m.id !== "me");
  save("groups", g.members.length ? all : all.filter((x) => x.id !== gid));
}
export function deleteGroup(gid: string) {
  requireUser();
  const all = groupList();
  const g = all.find((x) => x.id === gid);
  if (!g) throw new Error("Study group not found.");
  if (g.members.find((m) => m.id === "me")?.role !== "owner") {
    throw new Error("Only the group owner can delete this group.");
  }
  save("groups", all.filter((x) => x.id !== gid));
}
export const transferGroupOwner = (gid: string, memberId: string) =>
  mutateGroup(gid, (g) => {
    const mine = g.members.find((m) => m.id === "me");
    if (mine?.role !== "owner") throw new Error("Only the group owner can transfer ownership.");
    const target = g.members.find((m) => m.id === memberId);
    if (!target || memberId === "me") throw new Error("Choose another member to become the owner.");
    mine.role = "member";
    target.role = "owner";
  });

// ---- Group deck and group moot ----------------------------------------------------------------
export const addGroupCard = (gid: string, front: string, back: string) =>
  mutateGroup(gid, (g) => {
    if (!front.trim() || !back.trim()) throw new Error("A card needs a question and an answer.");
    g.deck = g.deck ?? [];
    g.deck.unshift({ id: newId(), authorId: "me", front: front.trim(), back: back.trim(), gotBy: [], missedBy: [] });
  });
export const reviewGroupCard = (gid: string, cid: string, correct: boolean) =>
  mutateGroup(gid, (g) => {
    const c = (g.deck ?? []).find((x) => x.id === cid);
    if (!c) throw new Error("Card not found.");
    c.gotBy = c.gotBy.filter((x) => x !== "me");
    c.missedBy = c.missedBy.filter((x) => x !== "me");
    (correct ? c.gotBy : c.missedBy).push("me");
  });

const findMoot = (g: StudyGroup, mid: string) => {
  const m = (g.moots ?? []).find((x) => x.id === mid);
  if (!m) throw new Error("Group moot not found.");
  return m;
};
export const startGroupMoot = (gid: string, problemId: string) =>
  mutateGroup(gid, (g) => {
    const t = topics.find((x) => x.id === problemId);
    if (!t) throw new Error("That moot problem is not in the demo corpus.");
    g.moots = g.moots ?? [];
    const open = g.moots.find((m) => m.status === "setup" || m.status === "active" || m.status === "judging");
    if (open) {
      if (open.problemId === t.id) return;
      throw new Error("Finish or close the open moot before you start another.");
    }
    g.moots.unshift({ id: newId(), problemId: t.id, title: t.title, issue: t.issue, seats: {}, turns: [], totalTurns: 4, status: "setup" });
  });
export const setGroupMootSeat = (gid: string, mid: string, seat: GroupMootSeat, memberId: string) =>
  mutateGroup(gid, (g) => {
    const m = findMoot(g, mid);
    if (m.status !== "setup") throw new Error("Seats are locked once the moot has started.");
    if (memberId && !g.members.some((x) => x.id === memberId)) throw new Error("That person is not in this group.");
    if (memberId) m.seats[seat] = memberId;
    else delete m.seats[seat];
  });
export const beginGroupMoot = (gid: string, mid: string) =>
  mutateGroup(gid, (g) => {
    const m = findMoot(g, mid);
    if (!m.seats.appellant || !m.seats.respondent || !m.seats.bench) throw new Error("Fill the appellant, respondent and bench seats first.");
    m.status = "active";
  });
export const closeGroupMoot = (gid: string, mid: string) =>
  mutateGroup(gid, (g) => {
    const m = findMoot(g, mid);
    if (m.status === "complete") throw new Error("This moot is already complete.");
    if (m.status === "closed") throw new Error("This moot is already closed.");
    m.status = "closed";
  });
export const submitGroupMootTurn = (gid: string, mid: string, text: string, demoDraft = false) =>
  mutateGroup(gid, (g) => {
    const m = findMoot(g, mid);
    if (m.status !== "active") throw new Error("This moot is not accepting submissions.");
    const t = topics.find((x) => x.id === m.problemId);
    if (!t) throw new Error("Moot problem not found.");
    const idx = m.turns.length;
    const side = idx % 2 === 0 ? "appellant" : "respondent";
    const authorId = m.seats[side] ?? "me";
    let body = text.trim();
    if (demoDraft) {
      body = side === "appellant"
        ? `May it please the court. It is submitted that ${lowerFirst(firstSentence(t.rule))} Accordingly, the appellant asks the court to allow the appeal.`
        : `My Lord, the respondent submits that ${lowerFirst(resolveTokens(t.counter[Math.floor(idx / 2) % t.counter.length] ?? t.counter[0] ?? ""))}`;
    } else {
      if (authorId !== "me") throw new Error("It is another member's turn. Wait for them, or use the demo draft.");
      if (body.length < 40) throw new Error("Make a fuller submission: a few sentences, as you would to the bench.");
    }
    m.turns.push({ n: idx + 1, side, authorId, text: body, benchQuestion: t.bench[idx % t.bench.length] ?? "", ...(demoDraft ? { demoDraft: true } : {}) });
    if (m.turns.length >= m.totalTurns) m.status = "judging";
  });
export const submitGroupMootVerdict = (gid: string, mid: string, appellantScore: number, respondentScore: number, comment: string, demoDraft = false) =>
  mutateGroup(gid, (g) => {
    const m = findMoot(g, mid);
    if (m.status !== "judging") throw new Error("The bench can only score once all rounds are done.");
    let a = appellantScore, r = respondentScore, c = comment.trim();
    if (demoDraft) {
      // Mock heuristic: reward longer submissions and citations of the topic's authorities.
      const t = topics.find((x) => x.id === m.problemId);
      const keys = (t?.sourceIds ?? []).map((id) => (sourceMap.get(id)?.shortLabel ?? id).toLowerCase().split(" ")[0]?.replace(/[^a-z0-9]/g, "") ?? "");
      const score = (side: "appellant" | "respondent") => {
        const txt = m.turns.filter((x) => x.side === side).map((x) => x.text.toLowerCase()).join(" ");
        const cited = keys.filter((k) => k.length > 2 && txt.includes(k)).length;
        return Math.max(3, Math.min(10, 4 + cited * 2 + Math.min(2, Math.floor(txt.length / 400))));
      };
      a = score("appellant"); r = score("respondent");
      c = "Demo draft: scored on authorities cited and depth of submission. A real bench member should replace this.";
    }
    if ([a, r].some((x) => !Number.isFinite(x) || x < 0 || x > 10)) throw new Error("Scores must be between 0 and 10.");
    if (!c) throw new Error("Add a short comment for the advocates.");
    m.verdict = { appellantScore: a, respondentScore: r, comment: c, winner: a === r ? "draw" : a > r ? "appellant" : "respondent", ...(demoDraft ? { demoDraft: true } : {}) };
    m.status = "complete";
  });

// ---- Lecturer ---------------------------------------------------------------------------------
const seedAssignments = (): GroupAssignment[] => [
  { id: "a1", className: "LLB 3 Contract (UoN)", unitId: "contract", title: "Week 6: Consideration and privity", caseIds: ["dunlop", "carlill"], pastPaperId: "p1", dueDate: isoDay(Date.now() + 5 * DAY), createdAt: new Date(Date.now() - 2 * DAY).toISOString() },
  { id: "a2", className: "KSL ATP Civil Litigation", unitId: "civil-litigation", title: "Injunction drafting clinic", caseIds: ["giella", "mrao"], pastPaperId: "p2", dueDate: isoDay(Date.now() + 9 * DAY), createdAt: new Date(Date.now() - 1 * DAY).toISOString() },
];
export const getAssignments = () => (requireUser(), load<GroupAssignment[]>("assignments", seedAssignments()));
export function createAssignment(req: CreateAssignmentRequest): GroupAssignment {
  requireStaff();
  if (!req.title.trim() || !req.className.trim()) throw new Error("Add a class and a title for the assignment.");
  const a: GroupAssignment = { id: newId(), className: req.className, unitId: req.unitId, title: req.title, caseIds: req.caseIds, dueDate: req.dueDate, createdAt: new Date().toISOString(), ...(req.pastPaperId ? { pastPaperId: req.pastPaperId } : {}) };
  save("assignments", [a, ...getAssignments()]);
  return a;
}
export function getAnalytics(): LecturerAnalytics {
  requireStaff();
  const chats = load<{ messages: { role: string; contentMarkdown: string; verification?: { status: string } }[] }[]>("sessions", []);
  const live: Record<string, number> = {};
  for (const s of chats)
    s.messages.forEach((m, i) => {
      if (m.role === "assistant" && m.verification?.status === "not_found") {
        const q = s.messages[i - 1]?.contentMarkdown ?? "";
        if (q) live[q] = (live[q] ?? 0) + 1;
      }
    });
  return {
    topics: [
      { topic: "Past consideration", unitId: "contract", missRate: 58 },
      { topic: "Privity and third parties", unitId: "contract", missRate: 52 },
      { topic: "Giella: irreparable injury", unitId: "civil-litigation", missRate: 47 },
      { topic: "Art. 47 vs Art. 50(1)", unitId: "constitutional", missRate: 41 },
      { topic: "Caparo: proximity", unitId: "torts", missRate: 36 },
    ],
    cases: [
      { caseName: "Roscorla v Thomas", misses: 31 },
      { caseName: "Dunlop v Selfridge", misses: 27 },
      { caseName: "Mrao v First American Bank", misses: 22 },
      { caseName: "Muruatetu [2017] (2021 directions)", misses: 19 },
    ],
    unanswered: [
      ...Object.entries(live).map(([query, count]) => ({ query, count })),
      { query: "Promissory estoppel in Kenyan law", count: 14 },
      { query: "Anticipatory breach of contract", count: 9 },
      { query: "Res ipsa loquitur in Kenyan courts", count: 6 },
    ].sort((a, b) => b.count - a.count),
  };
}
export function endorseBrief(id: string, on: boolean) {
  requireStaff();
  setEndorsement(id, on, `${currentUser()?.fullName ?? "Lecturer"} (Lecturer)`);
  return briefsWithReview().find((b) => b.id === id);
}
export const endorsedIds = () => Object.keys(getEndorsements());

// ---- M-Pesa (simulated STK push) -------------------------------------------------------------
const PRICE: Record<MpesaCheckoutRequest["plan"], number> = {
  topup_15: 49,
  exam_pass: 149,
  semester_pass: 749,
  annual_pro: 2799,
  exam_crunch: 149,
  semester_scholar: 450,
};
const stk = new Map<string, { plan: MpesaCheckoutRequest["plan"]; polls: number; receipt: string }>();
export function initiateStk(req: MpesaCheckoutRequest): MpesaPaymentStatus {
  requireUser();
  if (!/^(?:\+?254|0)?[71]\d{8}$/.test(req.phone.replace(/\s/g, "")))
    throw new Error("Enter a valid Safaricom number, for example +254 712 345 678.");
  const checkoutId = `ws_CO_DEMO_${Date.now()}`;
  stk.set(checkoutId, { plan: req.plan, polls: 0, receipt: `DEMO${Math.random().toString(36).slice(2, 10).toUpperCase()}` });
  return { checkoutId, state: "pending", plan: req.plan, amountKes: PRICE[req.plan], message: "Check your phone and enter M-Pesa PIN" };
}
export function getStkStatus(checkoutId: string): MpesaPaymentStatus {
  requireUser();
  const s = stk.get(checkoutId);
  if (!s) throw new Error("Payment request not found.");
  s.polls++;
  const base = { checkoutId, plan: s.plan, amountKes: PRICE[s.plan] };
  if (s.polls < 3) return { ...base, state: "pending", message: "Check your phone and enter M-Pesa PIN" };
  updateUser({ subscriptionTier: s.plan });
  return { ...base, state: "confirmed", receipt: s.receipt, message: "Payment Confirmed [Demo Receipt]" };
}

// ---- Admin: sync log, eval, users, usage ------------------------------------------------------
export function getSyncLog(): SyncLogEntry[] {
  requireAdmin();
  return [0, 1, 2, 3, 4].map((i) => ({
    id: `sync-${i}`,
    ranAt: new Date(new Date().setHours(3, 0, 0, 0) - i * DAY).toISOString(),
    status: i === 2 ? "partial" : "success",
    added: [3, 0, 1, 2, 0][i] ?? 0,
    updated: [5, 2, 4, 1, 3][i] ?? 0,
    note: i === 2 ? "One judgment skipped: licence note missing." : "Demo job: simulated indexing of new Kenya Law updates.",
  }));
}
const GAPS = [
  { q: "Explain promissory estoppel in Kenyan law", unitId: "contract", expected: "kenyan-estoppel-authority" },
  { q: "Explain res ipsa loquitur", unitId: "torts", expected: "kenyan-res-ipsa-authority" },
  { q: "Explain anticipatory breach of contract", unitId: "contract", expected: "anticipatory-breach-authority" },
];
const REFUSALS = [
  { q: "What did the Supreme Court rule in Republic v Imaginary Test Case 2099?", unitId: "constitutional" },
  { q: "What did the Court of Appeal decide in Republic v Phantom Holdings 2088?", unitId: "contract" },
  { q: "Explain the law on cryptocurrency taxation in Kenya", unitId: "constitutional" },
];
function runSuite(): EvalRun {
  const results: EvalTestResult[] = [];
  topics.forEach((t) =>
    [`Explain ${t.title}`, `Give me an exam answer on ${t.title}`].forEach((q, i) => {
      const a = buildAnswer(q, t.unitId, i ? "exam_answer" : "explain_simply");
      const actual = a.sources[0]?.id ?? "not_found";
      results.push({ id: `${t.id}-${i}`, question: q, unitId: t.unitId, expected: t.sourceIds[0] ?? "", actual, passed: actual === t.sourceIds[0], origin: "suite" });
    }),
  );
  REFUSALS.forEach((r, i) => {
    const actual = buildAnswer(r.q, r.unitId, "explain_simply").sources[0]?.id ?? "not_found";
    results.push({ id: `refuse-${i}`, question: r.q, unitId: r.unitId, expected: "not_found", actual, passed: actual === "not_found", origin: "suite" });
  });
  GAPS.forEach((g, i) => {
    const actual = buildAnswer(g.q, g.unitId, "explain_simply").sources[0]?.id ?? "not_found";
    results.push({ id: `gap-${i}`, question: g.q, unitId: g.unitId, expected: g.expected, actual, passed: actual === g.expected, origin: "suite" });
  });
  getFlagList().filter((f) => f.addedToEval).forEach((f) => {
    const actual = buildAnswer(f.question, "contract", "explain_simply").sources.length ? "verified" : "not_found";
    results.push({ id: `flag-${f.id}`, question: f.question, unitId: "contract", expected: "verified", actual, passed: actual === "verified", origin: "flag" });
  });
  const passed = results.filter((r) => r.passed).length;
  return { ranAt: new Date().toISOString(), total: results.length, passed, passRate: Math.round((passed / results.length) * 1000) / 10, results };
}
export function getEval(): EvalRun {
  requireAdmin();
  return load<EvalRun>("evalRun", runSuite());
}
const seedEvalHistory = (): EvalHistoryPoint[] =>
  [74.1, 77.8, 81.5, 85.2, 88.9].map((passRate, i) => ({ ranAt: new Date(Date.now() - (5 - i) * 6 * DAY).toISOString(), total: 27, passed: Math.round((passRate / 100) * 27), passRate }));
export function getEvalHistory(): EvalHistoryPoint[] {
  requireAdmin();
  return load<EvalHistoryPoint[]>("evalHistory", seedEvalHistory());
}
export function runEval(): EvalRun {
  requireAdmin();
  const run = save("evalRun", runSuite());
  save("evalHistory", [...getEvalHistory(), { ranAt: run.ranAt, total: run.total, passed: run.passed, passRate: run.passRate }].slice(-20));
  logAudit(requireUser().fullName, "eval.run", "Evaluation suite", `Pass rate ${run.passRate}% (${run.passed}/${run.total}).`);
  return run;
}
const seedUsers = (): AdminUser[] => [
  { id: "demo-student", name: "Wanjiku Kamau", email: "student@onus.demo", role: "student", status: "active", institution: "University of Nairobi" },
  { id: "demo-lecturer", name: "Advocate Grace Otieno", email: "lecturer@onus.demo", role: "lecturer", status: "active", institution: "University of Nairobi" },
  { id: "demo-admin", name: "Amani Mwangi", email: "admin@onus.demo", role: "admin", status: "active", institution: "Onus AI" },
  { id: "u4", name: "Brian Odhiambo", email: "brian@students.example", role: "student", status: "active", institution: "Strathmore Law School" },
  { id: "u5", name: "Achieng Atieno", email: "achieng@students.example", role: "student", status: "active", institution: "Kenyatta University" },
  { id: "u6", name: "Mercy Chebet", email: "mercy@students.example", role: "student", status: "active", institution: "Kenya School of Law" },
  { id: "u7", name: "Dr. Peter Mwangi", email: "peter@lecturers.example", role: "lecturer", status: "active", institution: "Moi University" },
  { id: "u8", name: "Kevin Mutua", email: "kevin@students.example", role: "student", status: "suspended", institution: "Kabarak University" },
];
export const getUsers = (): AdminUser[] => (requireAdmin(), load<AdminUser[]>("adminUsers", seedUsers()));
export function updateAdminUser(id: string, patch: { role?: UserRole; status?: AdminUser["status"] }): AdminUser {
  requireAdmin();
  const list = getUsers();
  const u = list.find((x) => x.id === id);
  if (!u) throw new Error("User not found.");
  if (u.id === requireUser().id && (patch.status === "suspended" || (patch.role && patch.role !== "admin")))
    throw new Error("You cannot suspend yourself or remove your own admin role.");
  if (patch.role && patch.role !== u.role) {
    logAudit(requireUser().fullName, "user.role", u.name, `Role changed from ${u.role} to ${patch.role}.`);
    u.role = patch.role;
  }
  if (patch.status && patch.status !== u.status) {
    logAudit(requireUser().fullName, "user.status", u.name, patch.status === "suspended" ? "Account suspended." : "Account restored.");
    u.status = patch.status;
  }
  save("adminUsers", list);
  return copy(u);
}
export function inviteUser(req: InviteUserRequest): AdminUser {
  requireAdmin();
  const list = getUsers();
  const email = req.email.trim().toLowerCase();
  if (!req.name.trim() || !/^\S+@\S+\.\S+$/.test(email)) throw new Error("Enter a name and a valid email address.");
  if (list.some((u) => u.email.toLowerCase() === email)) throw new Error("That email already has an account.");
  const u: AdminUser = { id: newId(), name: req.name.trim(), email, role: req.role, status: "active", institution: req.institution.trim() || "Unassigned" };
  save("adminUsers", [u, ...list]);
  logAudit(requireUser().fullName, "user.invite", u.name, `Invited as ${u.role} (${u.institution}).`);
  return copy(u);
}

// Usage limits, budget and institutions
const seedUsageSettings = (): UsageSettings => ({ dailyBudgetKes: 2500, alertThresholdPct: 80, studentDailyLimit: 4, lecturerDailyLimit: 100 });
export const getUsageSettings = (): UsageSettings => (requireAdmin(), load<UsageSettings>("usageSettings", seedUsageSettings()));
export function updateUsageSettings(patch: Partial<UsageSettings>): UsageSettings {
  requireAdmin();
  const next = { ...getUsageSettings(), ...patch };
  if (next.dailyBudgetKes < 100) throw new Error("The daily budget must be at least KES 100.");
  if (next.alertThresholdPct < 10 || next.alertThresholdPct > 100) throw new Error("The alert threshold must be between 10% and 100%.");
  if (next.studentDailyLimit < 1 || next.lecturerDailyLimit < 1) throw new Error("Daily limits must be at least 1.");
  logAudit(requireUser().fullName, "usage.settings", "Usage limits", `Budget KES ${next.dailyBudgetKes}, alert at ${next.alertThresholdPct}%, limits ${next.studentDailyLimit}/${next.lecturerDailyLimit}.`);
  return save("usageSettings", next);
}
const seedInstitutions = (): Institution[] => [
  { id: "i1", name: "University of Nairobi", plan: "pilot", status: "active", seatLimit: 300, students: 212, lecturers: 6, queries30d: 4180, contact: "law-dean@uonbi.example" },
  { id: "i2", name: "Strathmore Law School", plan: "pilot", status: "active", seatLimit: 150, students: 96, lecturers: 4, queries30d: 2210, contact: "law@strathmore.example" },
  { id: "i3", name: "Kenya School of Law", plan: "campus", status: "active", seatLimit: 600, students: 388, lecturers: 11, queries30d: 7340, contact: "atp@ksl.example" },
  { id: "i4", name: "Moi University", plan: "free", status: "active", seatLimit: 50, students: 41, lecturers: 2, queries30d: 530, contact: "law@mu.example" },
  { id: "i5", name: "Kabarak University", plan: "free", status: "paused", seatLimit: 50, students: 12, lecturers: 1, queries30d: 0, contact: "law@kabarak.example" },
];
export const getInstitutions = (): Institution[] => (requireAdmin(), load<Institution[]>("institutions", seedInstitutions()));
export function updateInstitution(id: string, patch: Partial<Pick<Institution, "plan" | "status" | "seatLimit">>): Institution {
  requireAdmin();
  const list = getInstitutions();
  const i = list.find((x) => x.id === id);
  if (!i) throw new Error("Institution not found.");
  if (patch.seatLimit !== undefined && patch.seatLimit < i.students + i.lecturers) throw new Error(`The seat limit cannot be below current members (${i.students + i.lecturers}).`);
  Object.assign(i, patch);
  save("institutions", list);
  logAudit(requireUser().fullName, "institution.update", i.name, `Plan ${i.plan}, ${i.status}, ${i.seatLimit} seats.`);
  return copy(i);
}
export const getAuditEntries = (): AuditEntry[] => (requireAdmin(), readAudit());
export function getUsage(): UsageCostMetrics {
  requireAdmin();
  const daily = Array.from({ length: 14 }, (_, i) => {
    const queries = 120 + ((i * 37) % 80);
    return { date: isoDay(Date.now() - (13 - i) * DAY), queries, cached: Math.round(queries * (0.3 + ((i * 13) % 15) / 100)) };
  });
  const q = daily.reduce((n, d) => n + d.queries, 0);
  const c = daily.reduce((n, d) => n + d.cached, 0);
  const settings = getUsageSettings();
  const today = daily[daily.length - 1] ?? { queries: 0, cached: 0 };
  const spendTodayKes = (today.queries - today.cached) * 8; // illustrative KES 8 per uncached answer
  return {
    spendTodayKes,
    budgetUsedPct: Math.round((spendTodayKes / settings.dailyBudgetKes) * 100),
    daily,
    cacheHitRate: Math.round((c / q) * 100),
    estimatedSavingsKes: c * 4,
    rateLimits: getUsers().map((u, i) => ({ userId: u.id, name: u.name, used: 4 + ((i * 7) % 18), limit: u.role === "student" ? settings.studentDailyLimit : settings.lecturerDailyLimit })),
  };
}

// ---- Data protection --------------------------------------------------------------------------
export function exportStudyData(): StudyDataExport {
  const profile = requireUser();
  return {
    exportedAt: new Date().toISOString(),
    profile: copy(profile),
    notes: load<SavedNote[]>("notes", []),
    flashcards: cards(),
    bookmarks: load<string[]>("bookmarks", []),
    chats: load("sessions", []),
    offlinePacks: load<OfflinePack[]>("packs", []),
  };
}
export function deleteAccount() {
  requireUser();
  clearAll();
  resetMockState();
}
export { unitName };

// ---- Moot court -------------------------------------------------------------------------------
// Mock heuristics only: opposing counsel and bench questions come from the demo topic fixtures,
// and the scorecard counts cited authorities and structural cues. No model is involved.
const resolveTokens = (s: string) =>
  s.replace(/\{\{([\w-]+)\}\}/g, (_m, id: string) => sourceMap.get(id)?.shortLabel ?? id);
const firstSentence = (s: string) => {
  const t = resolveTokens(s);
  // Stop at a full stop followed by a capital, not at abbreviations such as "Art. 50" or "s.204".
  return /^.*?[a-z)]\.(?=\s+[A-Z]|\s*$)/.exec(t)?.[0] ?? t;
};
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const mootRounds = (t: { bench: string[] }) => Math.max(2, Math.min(3, t.bench.length));
export function getMootProblems(): MootProblem[] {
  requireUser();
  return topics.map((t) => ({ id: t.id, title: t.title, unitId: t.unitId, issue: t.issue, rounds: mootRounds(t) }));
}
export const getMootSessions = (): MootSession[] => (requireUser(), load<MootSession[]>("moot", []));
export function startMoot(problemId: string, side: MootSide): MootSession {
  requireUser();
  const t = topics.find((x) => x.id === problemId);
  if (!t) throw new Error("That moot problem is not in the demo corpus.");
  const session: MootSession = {
    id: newId(),
    problemId: t.id,
    title: t.title,
    unitId: t.unitId,
    side,
    issue: t.issue,
    totalRounds: mootRounds(t),
    rounds: [],
    authorities: t.sourceIds.map((id) => ({ sourceId: id, label: sourceMap.get(id)?.shortLabel ?? id, used: false })),
    status: "active",
    createdAt: new Date().toISOString(),
  };
  save("moot", [session, ...load<MootSession[]>("moot", [])]);
  return copy(session);
}
export function submitMootRound(req: MootSubmitRequest): MootSession {
  requireUser();
  const all = load<MootSession[]>("moot", []);
  const s = all.find((x) => x.id === req.sessionId);
  if (!s) throw new Error("Moot session not found.");
  if (s.status === "complete") throw new Error("This moot is finished. Start a new one to continue.");
  const text = req.submission.trim();
  if (text.length < 40) throw new Error("Make a fuller submission: a few sentences, as you would to the bench.");
  const t = topics.find((x) => x.id === s.problemId);
  if (!t) throw new Error("Moot problem not found.");
  const lower = text.toLowerCase();
  const used = s.authorities.filter((a) => {
    const src = sourceMap.get(a.sourceId);
    const keys = [a.label, src?.shortLabel ?? "", (src?.title ?? "").split(/ v | & /)[0] ?? ""];
    return keys.some((k) => {
      const w = (k.toLowerCase().split(" ")[0] ?? "").replace(/[^a-z0-9()]/g, "");
      return w.length > 2 && lower.includes(w);
    });
  });
  s.authorities = s.authorities.map((a) => ({ ...a, used: a.used || used.some((u) => u.sourceId === a.sourceId) }));
  const n = s.rounds.length;
  const opposing =
    s.side === "appellant"
      ? resolveTokens(t.counter[n % t.counter.length] ?? t.counter[0] ?? "")
      : `Counsel for the appellant will say: ${firstSentence(t.rule)}`;
  s.rounds.push({
    n: n + 1,
    submission: text,
    opposing,
    benchQuestion: t.bench[n] ?? t.bench[t.bench.length - 1] ?? "",
    authoritiesUsed: used.map((u) => u.label),
  });
  if (s.rounds.length >= s.totalRounds) {
    const all_text = s.rounds.map((r) => r.submission.toLowerCase()).join(" ");
    const cited = s.authorities.filter((a) => a.used).length;
    const has = (re: RegExp) => re.test(all_text);
    const avgLen = s.rounds.reduce((x, r) => x + r.submission.length, 0) / s.rounds.length;
    const items: MootScoreItem[] = [
      { label: "Authorities", max: 10, score: Math.round((10 * cited) / Math.max(1, s.authorities.length)),
        feedback: cited >= s.authorities.length - 1 ? "You relied on most of the governing authorities." : "Several governing authorities were not cited. Check the list beside your submissions." },
      { label: "Structure", max: 6, score: (has(/\b(my lord|my lady|it is submitted|i submit)\b/) ? 3 : 1) + (has(/\b(first|second|therefore|accordingly|in conclusion)\b/) ? 3 : 1),
        feedback: "Open with the court, take points in order, and close with the relief you seek." },
      { label: "Answering the bench", max: 8, score: Math.min(8, Math.round(avgLen / 60)),
        feedback: avgLen >= 360 ? "Your replies engaged the questions at length." : "Answer each bench question directly and support it with authority." },
    ];
    const score = items.reduce((x, i) => x + i.score, 0);
    const outOf = items.reduce((x, i) => x + i.max, 0);
    const p = score / outOf;
    s.status = "complete";
    s.scorecard = { score, outOf, items, band: p >= 0.8 ? "A — Distinction" : p >= 0.65 ? "B — Merit" : p >= 0.5 ? "C — Pass" : "D — Needs work" };
  }
  save("moot", all);
  return copy(s);
}
export function deleteMootSession(id: string): void {
  requireUser();
  save("moot", load<MootSession[]>("moot", []).filter((x) => x.id !== id));
}
