import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Sparkles, Trash2, X } from "lucide-react";
import { api } from "@/services/api";
import { formatEatTime } from "@/lib/time";
import type { IracAttempt } from "@/types/api";
import { SourceCard } from "../tutor/source-card";
import { appendTranscript, VoiceMicButton } from "../ui/voice-input";

const UNITS = [
  ["torts", "Law of Torts"], ["contract", "Law of Contract"], ["social-foundations", "Social Foundations of Law"],
  ["constitutional", "Constitutional Law"], ["legal-systems", "Legal Systems and Methods"], ["criminal", "Criminal Law"],
] as const;
const UNIT_NAMES = new Map<string, string>(UNITS);

export function IracMarker({ paperId, onPaper }: { paperId: string; onPaper: (id: string) => void }) {
  const papers = useQuery({ queryKey: ["papers"], queryFn: api.getPastPapers });
  const attempts = useQuery({ queryKey: ["irac-attempts"], queryFn: api.getIracAttempts });
  const paper = papers.data?.find((p) => p.id === paperId);
  const [custom, setCustom] = useState("");
  const [unit, setUnit] = useState("contract");
  const [answer, setAnswer] = useState("");
  const [viewing, setViewing] = useState<IracAttempt | null>(null);
  const loadingAttemptRef = useRef(false);
  const client = useQueryClient();

  const mark = useMutation({
    mutationFn: api.reviewIrac,
    onSuccess: () => {
      setViewing(null);
      client.invalidateQueries({ queryKey: ["progress"] });
      client.invalidateQueries({ queryKey: ["irac-attempts"] });
      client.invalidateQueries({ queryKey: ["connect", "leaderboards"] });
    },
  });

  const removeAttempt = useMutation({
    mutationFn: api.deleteIracAttempt,
    onSuccess: (_res, id) => {
      if (viewing?.id === id) setViewing(null);
      client.invalidateQueries({ queryKey: ["irac-attempts"] });
    },
  });

  // Whenever the user picks a different question, clear the editor and previous feedback
  // unless we are explicitly restoring a saved attempt.
  useEffect(() => {
    if (loadingAttemptRef.current) {
      loadingAttemptRef.current = false;
      return;
    }
    setAnswer("");
    setViewing(null);
    mark.reset();
  }, [paperId]); // eslint-disable-line react-hooks/exhaustive-deps

  function loadAttempt(attempt: IracAttempt) {
    const nextPaperId = attempt.paperId ?? "";
    if (nextPaperId !== paperId) {
      loadingAttemptRef.current = true;
      onPaper(nextPaperId);
    }
    if (!nextPaperId) {
      setCustom(attempt.questionText);
      setUnit(attempt.unitId);
    }
    setAnswer(attempt.answerText);
    setViewing(attempt);
    mark.reset();
  }

  function startBlank() {
    setAnswer("");
    setViewing(null);
    mark.reset();
  }

  const questionText = paper ? paper.question : custom;
  const r = mark.data ?? viewing?.review;
  const savedList = attempts.data ?? [];

  return (
    <div className="irac-wrap">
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
                <div className="voice-field">
                  <textarea
                    rows={4}
                    value={custom}
                    onChange={(e) => {
                      setCustom(e.target.value);
                      if (viewing) setViewing(null);
                    }}
                    placeholder="Paste or type a problem question…"
                  />
                  <VoiceMicButton
                    label="Dictate problem question"
                    value={custom}
                    onChange={(next) => {
                      setCustom(next);
                      if (viewing) setViewing(null);
                    }}
                    onTranscript={(spoken) => {
                      setCustom((prev) => appendTranscript(prev, spoken));
                      if (viewing) setViewing(null);
                    }}
                  />
                </div>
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
            <div className="voice-field">
              <textarea className="irac-editor" rows={12} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="The issue is whether…" />
              <VoiceMicButton
                label="Dictate IRAC answer"
                value={answer}
                onChange={setAnswer}
                onTranscript={(spoken) => setAnswer((prev) => appendTranscript(prev, spoken))}
              />
            </div>
          </label>
          <div className="answer-actions">
            <button
              className="ink-button"
              disabled={mark.isPending || !questionText.trim() || !answer.trim()}
              onClick={() => mark.mutate({ questionText, answer, unitId: paper?.unitId ?? unit, ...(paper ? { paperId: paper.id } : {}) })}
            >
              {mark.isPending ? "Marking…" : "Mark my answer"}
              <span className="credit-cost-badge">3 credits</span>
            </button>
            {(answer.trim() || viewing) && (
              <button className="ghost" type="button" onClick={startBlank}>
                Clear answer
              </button>
            )}
          </div>
          {mark.isError && <p role="alert" className="form-error">{mark.error.message}</p>}
          <p className="micro">Submissions are saved automatically below so you can revisit your answers and feedback later.</p>
        </div>
        <div className="irac-pane feedback" aria-live="polite">
          {!r ? (
            <div className="empty-state"><h2>Examiner feedback appears here</h2><p>Write your answer, then submit it for structured feedback.</p></div>
          ) : (
            <>
              {viewing && (
                <p className="micro">SAVED ATTEMPT · {formatEatTime(viewing.createdAt)}</p>
              )}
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
              <h3>Marking scheme outline</h3>
              <ol className="model-outline">{r.modelOutline.map((o, i) => <li key={i}>{o}</li>)}</ol>
              {questionText.trim() && (
                <div className="answer-actions">
                  <Link
                    className="ghost"
                    to="/app"
                    search={{
                      q: paper ? `${paper.title}. ${paper.question}` : questionText.trim(),
                      unit: paper?.unitId ?? viewing?.unitId ?? unit,
                      mode: "exam_answer",
                    }}
                  >
                    <Sparkles size={14} /> Generate full model IRAC answer
                  </Link>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <section className="irac-history" aria-label="Saved IRAC practice attempts">
        <h3>Saved IRAC practice ({savedList.length})</h3>
        {attempts.isLoading && <p className="micro">Loading saved attempts…</p>}
        {!attempts.isLoading && savedList.length === 0 && (
          <p className="muted">Your marked IRAC answers will appear here so you can revisit them anytime.</p>
        )}
        <div className="irac-attempt-list">
          {savedList.map((a) => {
            const matchedPaper = a.paperId ? papers.data?.find((p) => p.id === a.paperId) : null;
            const heading = matchedPaper
              ? `${matchedPaper.institution} ${matchedPaper.year}: ${matchedPaper.title}`
              : a.questionText.slice(0, 95) + (a.questionText.length > 95 ? "…" : "");
            const active = viewing?.id === a.id;
            return (
              <article key={a.id} className={`irac-attempt-card${active ? " active" : ""}`}>
                <div>
                  <span className="micro">
                    {(UNIT_NAMES.get(a.unitId) ?? a.unitId).toUpperCase()} · {a.band} ({a.score}/{a.outOf}) · {formatEatTime(a.createdAt)}
                  </span>
                  <h4>{heading}</h4>
                  <p className="muted">{a.answerText.slice(0, 140)}{a.answerText.length > 140 ? "…" : ""}</p>
                </div>
                <div className="answer-actions">
                  <button className="ghost" type="button" onClick={() => loadAttempt(a)}>
                    {active ? "Viewing" : "View answer & feedback"}
                  </button>
                  <button
                    className="ghost"
                    type="button"
                    aria-label="Delete saved attempt"
                    disabled={removeAttempt.isPending}
                    onClick={() => removeAttempt.mutate(a.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
