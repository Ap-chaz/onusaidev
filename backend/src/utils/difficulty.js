/**
 * Cheap, deterministic difficulty estimate used to route a question to a cheaper or stronger model.
 * It never calls a model. Returns "simple", "standard" or "complex".
 */

const COMPARATIVE =
  /\b(compare|contrast|distinguish|difference between|differences between|similarities|versus|\bvs\.?\b|critically (discuss|evaluate|analy[sz]e)|to what extent|evaluate|assess)\b/i;
const MULTI_ISSUE =
  /\b(and also|in addition|furthermore|moreover|secondly|firstly|second issue|further,)\b/i;
const DEFINITIONAL =
  /^\s*(what is|what are|what does|define|meaning of|who was|who is|when was|ni nini|eleza maana)\b/i;

/**
 * @param {{ question: string, mode?: string, problemMode?: boolean, sourcesCount?: number }} input
 * @returns {"simple" | "standard" | "complex"}
 */
export function classifyDifficulty({ question, mode, problemMode = false, sourcesCount = 0 }) {
  const q = String(question ?? "").trim();
  const words = q ? q.split(/\s+/).length : 0;
  const questionMarks = (q.match(/\?/g) ?? []).length;

  let score = 0;
  if (words >= 60) score += 2;
  else if (words >= 30) score += 1;
  if (COMPARATIVE.test(q)) score += 2;
  if (MULTI_ISSUE.test(q) || questionMarks >= 2) score += 1;
  if (sourcesCount >= 4) score += 1;
  if (problemMode) score += 2;

  if (score >= 3) return "complex";

  const shortDefinition = words <= 14 && DEFINITIONAL.test(q) && !COMPARATIVE.test(q);
  if (shortDefinition && sourcesCount <= 3 && mode !== "moot") return "simple";
  return "standard";
}
