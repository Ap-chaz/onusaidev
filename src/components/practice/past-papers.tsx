import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { MessageSquare, Sparkles } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/services/api";
import type { PastPaperSolveResponse } from "@/types/api";
import { Markdown } from "@/components/tutor";

export function PastPapers({ onAttempt }: { onAttempt: (id: string) => void }) {
  const client = useQueryClient();
  const papers = useQuery({ queryKey: ["papers"], queryFn: api.getPastPapers });
  const [year, setYear] = useState("all");
  const [inst, setInst] = useState("all");
  const [unit, setUnit] = useState("all");
  const [solutions, setSolutions] = useState<Record<string, PastPaperSolveResponse>>({});
  const [solveError, setSolveError] = useState<Record<string, string>>({});

  const solveMut = useMutation({
    mutationFn: (paperId: string) => api.solvePastPaper(paperId),
    onSuccess: (res) => {
      setSolveError((prev) => ({ ...prev, [res.paperId]: "" }));
      setSolutions((prev) => ({ ...prev, [res.paperId]: res }));
      void client.invalidateQueries({ queryKey: ["papers"] });
      void client.invalidateQueries({ queryKey: ["me"] });
      if (res.locked) {
        window.dispatchEvent(new CustomEvent("onus:insufficient-credits"));
      }
    },
    onError: (err, paperId) => {
      setSolveError((prev) => ({
        ...prev,
        [paperId]: err instanceof Error ? err.message : "Could not solve this past paper right now.",
      }));
    },
  });

  const all = papers.data ?? [];
  const uniq = (xs: (string | number)[]) => [...new Set(xs.map(String))].sort();
  const list = all.filter((p) => (year === "all" || String(p.year) === year) && (inst === "all" || p.institution === inst) && (unit === "all" || p.unitId === unit));
  return (
    <div>
      <div className="filter-row">
        <label>Year<select value={year} onChange={(e) => setYear(e.target.value)}><option value="all">All years</option>{uniq(all.map((p) => p.year)).map((y) => <option key={y}>{y}</option>)}</select></label>
        <label>University / KSL<select value={inst} onChange={(e) => setInst(e.target.value)}><option value="all">All institutions</option>{uniq(all.map((p) => p.institution)).map((y) => <option key={y}>{y}</option>)}</select></label>
        <label>Unit<select value={unit} onChange={(e) => setUnit(e.target.value)}><option value="all">All units</option>{uniq(all.map((p) => p.unitId)).map((y) => <option key={y}>{y}</option>)}</select></label>
      </div>
      <p className="micro">Practice question bank for exam preparation.</p>
      {papers.isLoading && <p className="micro">Loading…</p>}
      <div className="paper-list">
        {list.map((p) => {
          const solved = solutions[p.id];
          const err = solveError[p.id];
          const isSolving = solveMut.isPending && solveMut.variables === p.id;
          return (
            <article className="paper-card" key={p.id}>
              <span className="micro">
                {p.institution.toUpperCase()} · {p.year} · {p.level} · {p.marks} MARKS
                {p.hasCachedSolution ? " · VERIFIED IRAC CACHED" : ""}
              </span>
              <h2>{p.title}</h2>
              <p>{p.question}</p>
              <div className="answer-actions">
                <Link
                  className="solve-onus-btn"
                  to="/app"
                  search={{
                    q: `${p.title}. ${p.question}`.trim(),
                    unit: p.unitId,
                    mode: "exam_answer",
                    autoAsk: "1",
                  }}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  <span>Ask Onus</span>
                  <span className="solve-onus-badge">
                    {p.hasCachedSolution ? "Cached · Free on Pass" : "3 credits"}
                  </span>
                </Link>
                <button className="ghost" onClick={() => onAttempt(p.id)}>Attempt in IRAC Marker</button>
              </div>
              {err && <p className="field-error" style={{ marginTop: 8 }}>{err}</p>}
              {solved && !solved.locked && solved.solution && (
                <div className="card" style={{ marginTop: 12, padding: 14 }}>
                  <div className="micro" style={{ marginBottom: 8 }}>
                    {solved.cached
                      ? "Cached Verified IRAC Solution · 0 credits charged"
                      : `Generated & Verified IRAC Solution · ${solved.creditsCharged} credits charged`}
                  </div>
                  <Markdown text={solved.solution} />
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)", display: "flex", justifyContent: "flex-end" }}>
                    <Link
                      className="ghost"
                      to="/app"
                      search={{ q: `Explain the law behind this problem question: ${p.title}. ${p.question}`, unit: p.unitId }}
                      style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 34, fontSize: 11 }}
                    >
                      <MessageSquare size={13} aria-hidden="true" />
                      Ask follow-up in Tutor Chat (1 credit)
                    </Link>
                  </div>
                </div>
              )}
              {solved && solved.locked && (
                <div className="card" style={{ marginTop: 12, padding: 14 }}>
                  <div className="micro" style={{ marginBottom: 6 }}>
                    Preview (3 lines) — Cached Verified IRAC Solution
                  </div>
                  <div style={{ opacity: 0.85 }}>
                    <Markdown text={solved.preview ?? ""} />
                  </div>
                  <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                    <span className="micro">
                      {solved.message ??
                        "Full Verified IRAC Solution ready — unlock with Exam Pass KES 149 or Semester Pass KES 749"}
                    </span>
                    <button
                      type="button"
                      className="solve-onus-btn"
                      onClick={() => window.dispatchEvent(new CustomEvent("onus:insufficient-credits"))}
                    >
                      Unlock with M-Pesa
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {!list.length && !papers.isLoading && <div className="empty-state"><h2>No papers match</h2><p>Loosen a filter to see more.</p></div>}
    </div>
  );
}
