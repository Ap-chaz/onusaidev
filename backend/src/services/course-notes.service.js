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

const NUMBER_WORDS = {
  "1": "one",
  "2": "two",
  "3": "three",
  "4": "four",
  "5": "five",
  "6": "six",
  "7": "seven",
  "8": "eight",
  "9": "nine",
  "10": "ten",
  "11": "eleven",
  "12": "twelve",
  "13": "thirteen",
  "14": "fourteen",
  "15": "fifteen",
  "16": "sixteen",
  "17": "seventeen",
  "18": "eighteen",
};

function extractPhraseBigrams(question) {
  const words = String(question ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => (w.length >= 3 || /^\d+$/.test(w)) && !NOTE_FILLER.has(w));
  const bigrams = [];
  for (let i = 0; i < words.length - 1; i += 1) {
    bigrams.push(`${words[i]} ${words[i + 1]}`);
  }
  // Expand "chapter 8 9 and 10" -> "chapter eight", "chapter nine", "chapter ten"
  const lower = String(question ?? "").toLowerCase();
  const headingMatch = lower.match(/\b(chapter|part|schedule)\s+([0-9,\sand]+)/g);
  if (headingMatch) {
    for (const seg of headingMatch) {
      const head = seg.split(/\s+/)[0];
      const nums = seg.match(/\b\d+\b/g) ?? [];
      for (const n of nums) {
        bigrams.push(`${head} ${n}`);
        if (NUMBER_WORDS[n]) {
          bigrams.push(`${head} ${NUMBER_WORDS[n]}`);
          words.push(NUMBER_WORDS[n]);
        }
      }
    }
  }
  return { words: [...new Set(words.filter((w) => w.length >= 3))], bigrams: [...new Set(bigrams)] };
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
      uploaderRole: String(c.uploaderRole ?? "ADMIN").toLowerCase(),
      isStudentNote: String(c.uploaderRole ?? "").toUpperCase() === "STUDENT",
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

  if (!fallbackAllUnits) {
    if (!studyUnit || (!studyUnit.code && !studyUnit.name)) return [];
    const unitChunks = await lecturerRepo.findCourseNoteChunks({
      unitCode: studyUnit.code ?? null,
      unitName: studyUnit.name ?? null,
    });
    return scoreChunks(unitChunks, terms, rawWords, bigrams, max);
  }

  // When Auto-detect Unit is active (fallbackAllUnits = true), search across all units so a
  // tangential match in an auto-detected unit cannot hide the primary document (e.g. the
  // Constitution of Kenya in Constitutional Law when Legal Systems was auto-detected).
  const allChunks = await lecturerRepo.findCourseNoteChunks({
    unitCode: null,
    unitName: null,
    limit: 5000,
  });
  return scoreChunks(allChunks, terms, rawWords, bigrams, max);
}
