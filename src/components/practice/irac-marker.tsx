import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { api } from "@/services/api";
import { SourceCard } from "../tutor/source-card";

const UNITS = [
  ["torts", "Law of Torts"], ["contract", "Law of Contract"], ["social-foundations", "Social Foundations of Law"],
  ["constitutional", "Constitutional Law"], ["legal-systems", "Legal Systems and Methods"],
] as const;
export function IracMarker({ paperId, onPaper }: { paperId: string; onPaper: (id: string) => void }) {
  const papers = useQuery({ queryKey: ["papers"], queryFn: api.getPastPapers });
  const paper = papers.data?.find((p) => p.id === paperId);
  const [custom, setCustom] = useState("");
  const [unit, setUnit] = useState("contract");
  const [answer, setAnswer] = useState("");
  const client = useQueryClient();
  const mark = useMutation({
    mutationFn: api.reviewIrac,
    onSuccess: () => client.invalidateQueries({ queryKey: ["progress"] }),
  });
  useEffect(() => mark.reset(), [paperId]); // eslint-disable-line react-hooks/exhaustive-deps
  const questionText = paper ? paper.question : custom;
  const r = mark.data;
  return (
    <div className="irac-split">
      <div className="irac-pane">
        <label>
          Question
          <select value={paperId} onChange={(e) => onPaper(e.target.value)}>
            <option value="">Write my own question…</option>
            {papers.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.institution} {p.year}: {p.title}
              </option>
            ))}
          </select>
        </label>
        {paper ? (
          <div className="problem-question">
            <span className="micro">
              {paper.institution.toUpperCase()} · {paper.year} · {paper.marks} MARKS · PRACTICE QUESTION
            </span>
            <p>{paper.question}</p>
          </div>
        ) : (
          <>
            <label>
              Your problem question
              <textarea rows={4} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Paste or type a problem question…" />
            </label>
            <label>
              Unit
              <select value={unit} onChange={(e) => setUnit(e.target.value)}>
                {UNITS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
              </select>
            </label>
          </>
        )}
        <label>
          Your answer (Issue, Rule, Application, Conclusion)
          <textarea className="irac-editor" rows={12} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="The issue is whether…" />
        </label>
        <button
          className="ink-button"
          disabled={mark.isPending || !questionText.trim() || !answer.trim()}
          onClick={() => mark.mutate({ questionText, answer, unitId: paper?.unitId ?? unit, ...(paper ? { paperId: paper.id } : {}) })}
        >
          {mark.isPending ? "Marking…" : "Mark my answer"}
        </button>
        {mark.isError && <p role="alert" className="form-error">{mark.error.message}</p>}
        <p className="micro">Automated practice feedback — consult your lecturer for formal grading.</p>
      </div>
      <div className="irac-pane feedback" aria-live="polite">
        {!r ? (
          <div className="empty-state"><h2>Examiner feedback appears here</h2><p>Write your answer, then submit it for structured feedback.</p></div>
        ) : (
          <>
            <div className="band-card">
              <span className="micro">OVERALL BAND</span>
              <h2>{r.band}</h2>
              <p className="mono">{r.score} / {r.outOf}</p>
              {r.overall && <p>{r.overall}</p>}
              <p className="micro">{r.marking === "ai" ? "Marked by the AI examiner against verified sources" : "Rule-based marking (AI examiner unavailable)"}</p>
            </div>
            {!!r.strengths?.length && (<><h3>What worked</h3><ul>{r.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></>)}
            {!!r.improvements?.length && (<><h3>To improve</h3><ul>{r.improvements.map((x, i) => <li key={i}>{x}</li>)}</ul></>)}
            <ul className="irac-checklist">
              {r.components.map((c) => (
                <li key={c.key} className={c.met ? "met" : "unmet"}>
                  {c.met ? <Check size={16} /> : <X size={16} />}
                  <div>
                    <strong>{c.label}</strong> <span className="mono">{c.score}/{c.max}</span>
                    <p>{c.feedback}</p>
                  </div>
                </li>
              ))}
            </ul>
            {!!r.missedAuthorities.length && (
              <>
                <h3>Authorities you did not mention</h3>
                {r.missedAuthorities.map((s) => <SourceCard key={s.id} source={s} />)}
              </>
            )}
            <h3>Improved model outline</h3>
            <ol className="model-outline">{r.modelOutline.map((o, i) => <li key={i}>{o}</li>)}</ol>
          </>
        )}
      </div>
    </div>
  );
}
