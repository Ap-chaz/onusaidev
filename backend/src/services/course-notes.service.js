import { tokenize } from "./retrieval.service.js";

/**
 * Course notes: lecturer material (PDF notes made from lecture recordings) uploaded through the
 * admin library. It is shown to students in its own labelled panel. It is NOT verified law, is
 * never passed to the citation verifier as an authority, and is never cited as one.
 */

const MIN_SCORE = 0.3;
const SNIPPET_CHARS = 700;

const NOTE_FILLER = new Set([
  "what",
  "does",
  "is",
  "are",
  "the",
  "a",
  "an",
  "of",
  "in",
  "to",
  "for",
  "about",
  "state",
  "states",
  "mean",
  "means",
  "meaning",
  "explain",
  "define",
  "according",
  "kindly",
  "please",
  "tell",
  "me",
  "us",
  "on",
  "by",
  "and",
  "or",
  "under",
]);

function extractPhraseBigrams(question) {
  const words = String(question ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !NOTE_FILLER.has(w));
  const bigrams = [];
  for (let i = 0; i < words.length - 1; i += 1) {
    bigrams.push(`${words[i]} ${words[i + 1]}`);
  }
  return { words: [...new Set(words)], bigrams };
}

/** Window of the chunk that holds the most question terms or exact phrase. */
function bestSnippet(content, terms, bigrams = []) {
  const text = String(content).replace(/\s+/g, " ").trim();
  if (text.length <= SNIPPET_CHARS) return text;
  const sentences = text.split(/(?<=[.!?])\s+/);
  let best = { score: -1, start: 0 };
  for (let i = 0; i < sentences.length; i += 1) {
    const window = sentences.slice(i, i + 4).join(" ");
    const lowerWin = window.toLowerCase();
    const toks = new Set(tokenize(window));
    let score = 0;
    for (const bg of bigrams) if (lowerWin.includes(bg)) score += 3;
    for (const t of terms) if (toks.has(t)) score += 1;
    if (score > best.score) best = { score, start: i };
  }
  let out = sentences.slice(best.start, best.start + 6).join(" ");
  if (out.length > SNIPPET_CHARS) out = `${out.slice(0, SNIPPET_CHARS).replace(/\s+\S*$/, "")}…`;
  return out;
}

function scoreChunks(chunks, terms, rawWords, bigrams, max) {
  const scored = [];
  for (const c of chunks) {
    const lower = String(c.content ?? "").toLowerCase();
    const toks = new Set(tokenize(c.content));
    let phraseHits = 0;
    for (const bg of bigrams) {
      if (lower.includes(bg)) phraseHits += 1;
    }
    let hit = 0;
    for (const t of terms) if (toks.has(t)) hit += 1;
    let rawHit = 0;
    for (const w of rawWords) {
      if (lower.includes(w)) rawHit += 1;
    }
    const termScore = terms.length > 0 ? hit / terms.length : 0;
    const rawScore = rawWords.length > 0 ? rawHit / rawWords.length : 0;
    if (phraseHits > 0) {
      scored.push({ c, score: 1 + phraseHits * 0.5 + Math.max(termScore, rawScore) });
    } else if (hit >= 2 && termScore >= MIN_SCORE) {
      scored.push({ c, score: termScore });
    } else if (rawWords.length >= 2 && rawHit >= 2 && rawScore >= 0.5) {
      scored.push({ c, score: rawScore * 0.85 });
    }
  }
  scored.sort((a, b) => b.score - a.score);

  const seen = new Set();
  const out = [];
  for (const { c } of scored) {
    if (seen.has(c.documentId + c.pageNumber)) continue;
    seen.add(c.documentId + c.pageNumber);
    out.push({
      id: c.id,
      title: c.materialTitle || c.sourceFile || "Lecture notes",
      lectureDate: c.lectureDate ?? null,
      page: c.pageNumber || 0,
      text: bestSnippet(c.content, terms, bigrams),
    });
    if (out.length >= max) break;
  }
  return out;
}

/**
 * @param {{ lecturerRepo: any, studyUnit: { code?: string|null, name?: string|null } | null,
 *           question: string, max?: number, fallbackAllUnits?: boolean }} input
 * @returns {Promise<Array<{ id: string, title: string, lectureDate: string|null, page: number,
 *           text: string }>>}
 */
export async function retrieveCourseNotes({
  lecturerRepo,
  studyUnit,
  question,
  max = 3,
  fallbackAllUnits = false,
}) {
  if (typeof lecturerRepo?.findCourseNoteChunks !== "function") return [];
  const terms = [...new Set(tokenize(question))];
  const { words: rawWords, bigrams } = extractPhraseBigrams(question);
  if (terms.length < 2 && bigrams.length === 0 && rawWords.length < 2) return [];

  if (studyUnit && (studyUnit.code || studyUnit.name)) {
    const unitChunks = await lecturerRepo.findCourseNoteChunks({
      unitCode: studyUnit.code ?? null,
      unitName: studyUnit.name ?? null,
    });
    const unitMatches = scoreChunks(unitChunks, terms, rawWords, bigrams, max);
    if (unitMatches.length > 0 || !fallbackAllUnits) return unitMatches;
  } else if (!fallbackAllUnits) {
    return [];
  }

  const allChunks = await lecturerRepo.findCourseNoteChunks({
    unitCode: null,
    unitName: null,
    limit: 1200,
  });
  return scoreChunks(allChunks, terms, rawWords, bigrams, max);
}
