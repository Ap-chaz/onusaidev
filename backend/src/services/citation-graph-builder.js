/**
 * Derives citation-graph nodes and edges from case briefs' `statutesAndCasesCited` lists, so the
 * graph grows with the corpus instead of relying on a hand-kept handful of links.
 * Pure function: the seed script persists the result.
 */

/** @param {string} s */
export const normalizeAuthority = (s) =>
  String(s)
    .toLowerCase()
    .replace(/\((?:kenya|kenyan[^)]*|common law[^)]*|pre-1897[^)]*|reception[^)]*)\)/g, " ")
    .replace(/[‘’']/g, "")
    .replace(/&/g, " and ")
    .replace(/\bvs?\.?\b/g, " v ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** @param {string} s */
const slug = (s) => normalizeAuthority(s).replace(/ /g, "-").slice(0, 56);

/** Remove a trailing neutral citation or year so "Rylands v Fletcher (1868) LR 3 HL 330" keys as the case name. */
const caseKey = (s) => normalizeAuthority(s.replace(/[\[(]\s*\d{4}\s*[\])].*$/, ""));

/** @param {string} c */
function inferKind(c) {
  if (/\bv\b|\bvs\b/i.test(c)) return "case";
  if (/constitution/i.test(c)) return "constitution";
  return "statute";
}

/**
 * @param {{
 *   briefs: { id: string, caseName: string, citation?: string, court?: string, year?: number, treatmentStatus?: string, holding?: string, statutesAndCasesCited?: string[] }[],
 *   existingNodes?: { id: string, label: string, citation?: string }[],
 * }} input
 * @returns {{ nodes: { id: string, label: string, citation: string, court: string|null, year: number|null, treatmentStatus: string|null, summary: string, briefId: string|null }[], edges: { from: string, to: string, relation: string }[] }}
 */
export function buildCitationGraph({ briefs, existingNodes = [] }) {
  /** @type {Map<string, string>} normalized key -> node id */
  const byKey = new Map();
  const nodes = new Map();
  const existingIds = new Set(existingNodes.map((n) => n.id));

  for (const n of existingNodes) {
    byKey.set(normalizeAuthority(`${n.label} ${n.citation ?? ""}`), n.id);
    byKey.set(normalizeAuthority(n.label), n.id);
  }
  for (const b of briefs) {
    const id = b.id;
    byKey.set(caseKey(b.caseName), id);
    if (!existingIds.has(id)) {
      nodes.set(id, {
        id,
        label: b.caseName.slice(0, 200),
        citation: (b.citation ?? "").slice(0, 200),
        court: b.court ?? null,
        year: b.year ?? null,
        treatmentStatus: b.treatmentStatus ?? null,
        summary: (b.holding ?? "").slice(0, 300),
        briefId: b.id,
      });
    }
  }

  const edges = new Map();
  for (const b of briefs) {
    for (const raw of b.statutesAndCasesCited ?? []) {
      const key = normalizeAuthority(raw);
      let target = byKey.get(key) ?? byKey.get(caseKey(raw));
      if (!target) {
        target = `auth-${slug(raw)}`;
        if (!nodes.has(target) && !existingIds.has(target)) {
          const kind = inferKind(raw);
          nodes.set(target, {
            id: target,
            label: raw
              .replace(/\s*\((?:Kenya|Kenyan[^)]*|common law[^)]*|pre-1897[^)]*)\)/gi, "")
              .trim()
              .slice(0, 200),
            citation: "",
            court: null,
            year: Number(/\b(1[5-9]\d\d|20\d\d)\b/.exec(raw)?.[1]) || null,
            treatmentStatus: kind === "case" ? null : "good_law",
            summary:
              kind === "case"
                ? "Authority cited in the corpus."
                : "Legislation cited in the corpus.",
            briefId: null,
          });
        }
        byKey.set(key, target);
      }
      if (target === b.id) continue;
      edges.set(`${b.id}>${target}`, { from: b.id, to: target, relation: "relied_on" });
    }
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}
