/**
 * Pre-generation Source Coverage Gate.
 *
 * Parses explicit statutory/constitutional entities from a student's query
 * (chapters, articles, sections) and verifies that retrieved sources actually
 * cover each requested entity, pulling missing per-entity sources from the
 * corpus when available and reporting any remaining gaps.
 */

const CHAPTER_WORD_MAP = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
};

/**
 * Extract requested Chapters, Articles, and Sections from a query.
 * @param {string} question
 * @returns {{ chapters: number[], articles: number[], sections: string[] }}
 */
export function extractQueryEntities(question) {
  const q = String(question ?? "");
  const chapters = new Set();
  const articles = new Set();
  const sections = new Set();

  // "chapter 8 9 and 10", "chapters 8, 9, 10", "chapter eight"
  for (const m of q.matchAll(/\bchapters?\s+([0-9,\s]+(?:(?:and|&)\s*\d+)?)/gi)) {
    for (const n of m[1].matchAll(/\b(\d{1,2})\b/g)) {
      const num = Number(n[1]);
      if (num >= 1 && num <= 18) chapters.add(num);
    }
  }
  for (const m of q.matchAll(/\bchapter\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen)\b/gi)) {
    const num = CHAPTER_WORD_MAP[m[1].toLowerCase()];
    if (num) chapters.add(num);
  }

  // "Article 152", "Articles 95 and 96", "Arts. 162-169"
  for (const m of q.matchAll(/\b(?:articles?|arts?\.?)\s+([0-9,\s–-]+(?:(?:and|&)\s*\d+)?)/gi)) {
    const seg = m[1];
    const range = seg.match(/^(\d{1,3})\s*[–-]\s*(\d{1,3})/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (end >= start && end - start <= 40) {
        for (let a = start; a <= end; a += 1) articles.add(a);
      }
    } else {
      for (const n of seg.matchAll(/\b(\d{1,3})\b/g)) {
        articles.add(Number(n[1]));
      }
    }
  }

  // "Section 3(3)", "s. 2(1)"
  for (const m of q.matchAll(/\b(?:sections?|s\.?)\s+(\d+(?:\(\d+\))?(?:\([a-z]\))?)/gi)) {
    sections.add(m[1]);
  }

  return {
    chapters: [...chapters].sort((a, b) => a - b),
    articles: [...articles].sort((a, b) => a - b),
    sections: [...sections],
  };
}

function sourceBlob(s) {
  return [s.id, s.title, s.shortLabel, s.citation, s.section, s.paragraphRef, s.principle, s.excerpt]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function sourceCoversChapter(s, ch) {
  if (s.id === `cok-ch${ch}`) return true;
  const blob = sourceBlob(s);
  return new RegExp(`\\bchapter\\s+${ch}\\b`, "i").test(blob);
}

function sourceCoversArticle(s, art) {
  if (s.id === `cok-art${art}`) return true;
  const blob = sourceBlob(s);
  return new RegExp(`\\b(?:article|art\\.?)\\s+${art}\\b`, "i").test(blob);
}

function sourceCoversSection(s, sec) {
  const blob = sourceBlob(s);
  const esc = sec.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b(?:section|s\\.?)\\s*${esc}(?![a-z0-9(])`, "i").test(blob);
}

/** Key representative articles per chapter so multi-chapter queries get rich, accurate coverage. */
const CHAPTER_KEY_ARTICLES = {
  1: ["cok-art1", "cok-art2", "cok-art3"],
  2: ["cok-art4", "cok-art10"],
  4: ["cok-art19", "cok-art24", "cok-art27", "cok-art47", "cok-art48", "cok-art50"],
  6: ["cok-art73", "cok-art75"],
  8: ["cok-art93", "cok-art94", "cok-art95", "cok-art96", "cok-art118", "cok-art124"],
  9: ["cok-art129", "cok-art131", "cok-art147", "cok-art152", "cok-art156", "cok-art157"],
  10: ["cok-art159", "cok-art160", "cok-art162", "cok-art169", "cok-art171", "cok-art173"],
  11: ["cok-art174", "cok-art175", "cok-art176", "cok-art185"],
  12: ["cok-art201", "cok-art228", "cok-art229"],
  15: ["cok-art248", "cok-art249"],
  16: ["cok-art255", "cok-art256", "cok-art257"],
};

/**
 * Ensure retrieved sources cover every requested chapter/article/section when present in `allSources`.
 * Returns the expanded sources (capped cleanly) and a coverage summary `{ covered, missing }`.
 *
 * @param {{ question: string, sources: any[], allSources: any[], maxTotal?: number }} input
 */
export function ensureEntityCoverage({ question, sources = [], allSources = [], maxTotal = 16 }) {
  const entities = extractQueryEntities(question);
  const byId = new Map(allSources.map((s) => [s.id, s]));
  const selected = new Map(sources.map((s) => [s.id, s]));
  const covered = [];
  const missing = [];

  for (const ch of entities.chapters) {
    let has = [...selected.values()].some((s) => sourceCoversChapter(s, ch));
    if (!has) {
      const chDoc = byId.get(`cok-ch${ch}`) ?? allSources.find((s) => sourceCoversChapter(s, ch));
      if (chDoc) {
        selected.set(chDoc.id, chDoc);
        has = true;
      }
    }
    // Also pull key articles for chapters 8, 9, 10 so details like Art 95, 118, 124, 152, 156, 157, 159(2), 162, 171 are present.
    for (const artId of CHAPTER_KEY_ARTICLES[ch] ?? []) {
      const artDoc = byId.get(artId);
      if (artDoc && selected.size < maxTotal) {
        selected.set(artDoc.id, artDoc);
      }
    }
    if (has) covered.push(`Chapter ${ch}`);
    else missing.push(`Chapter ${ch}`);
  }

  for (const art of entities.articles) {
    let has = [...selected.values()].some((s) => sourceCoversArticle(s, art));
    if (!has) {
      const artDoc = byId.get(`cok-art${art}`) ?? allSources.find((s) => sourceCoversArticle(s, art));
      if (artDoc) {
        selected.set(artDoc.id, artDoc);
        has = true;
      }
    }
    if (has) covered.push(`Article ${art}`);
    else missing.push(`Article ${art}`);
  }

  for (const sec of entities.sections) {
    let has = [...selected.values()].some((s) => sourceCoversSection(s, sec));
    if (!has) {
      const secDoc = allSources.find((s) => sourceCoversSection(s, sec));
      if (secDoc) {
        selected.set(secDoc.id, secDoc);
        has = true;
      }
    }
    if (has) covered.push(`Section ${sec}`);
    else missing.push(`Section ${sec}`);
  }

  const out = [...selected.values()]
    .slice(0, maxTotal)
    .map((s, idx) => ({ ...s, index: idx + 1 }));

  return {
    sources: out,
    entities,
    covered,
    missing,
  };
}
