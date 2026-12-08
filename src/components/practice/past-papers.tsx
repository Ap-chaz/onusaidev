import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";

export function PastPapers({ onAttempt }: { onAttempt: (id: string) => void }) {
  const papers = useQuery({ queryKey: ["papers"], queryFn: api.getPastPapers });
  const [year, setYear] = useState("all");
  const [inst, setInst] = useState("all");
  const [unit, setUnit] = useState("all");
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
      <p className="micro">Demo question bank: written for this prototype, not official past papers.</p>
      {papers.isLoading && <p className="micro">Loading…</p>}
      <div className="paper-list">
        {list.map((p) => (
          <article className="paper-card" key={p.id}>
            <span className="micro">{p.institution.toUpperCase()} · {p.year} · {p.level} · {p.marks} MARKS</span>
            <h2>{p.title}</h2>
            <p>{p.question}</p>
            <div className="answer-actions">
              <button className="ghost" onClick={() => onAttempt(p.id)}>Attempt in IRAC Marker</button>
              <Link className="ghost" to="/app" search={{ q: `Explain the law behind this problem question: ${p.title}. ${p.question}` }}>Ask Onus to Explain</Link>
            </div>
          </article>
        ))}
      </div>
      {!list.length && !papers.isLoading && <div className="empty-state"><h2>No papers match</h2><p>Loosen a filter to see more.</p></div>}
    </div>
  );
}
