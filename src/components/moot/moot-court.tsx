import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Circle, Timer, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { MootSession, MootSide } from "@/types/api";
import { appendTranscript, VoiceMicButton } from "../ui/voice-input";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function Setup({ onStart }: { onStart: (s: MootSession) => void }) {
  const problems = useQuery({ queryKey: ["moot-problems"], queryFn: api.getMootProblems });
  const client = useQueryClient();
  const [problemId, setProblemId] = useState("");
  const [side, setSide] = useState<MootSide>("appellant");
  const start = useMutation({
    mutationFn: () => api.startMoot(problemId || (problems.data?.[0]?.id ?? ""), side),
    onSuccess: (s) => { client.invalidateQueries({ queryKey: ["moot-sessions"] }); onStart(s); },
  });
  const chosen = problems.data?.find((p) => p.id === (problemId || problems.data?.[0]?.id));
  return (
    <form className="moot-setup" onSubmit={(e) => { e.preventDefault(); start.mutate(); }}>
      <label>Moot problem
        <select value={problemId || (problems.data?.[0]?.id ?? "")} onChange={(e) => setProblemId(e.target.value)}>
          {problems.data?.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
      </label>
      {chosen && <p className="micro">Issue: {chosen.issue} · {chosen.rounds} rounds</p>}
      <fieldset className="moot-side">
        <legend>Your side</legend>
        {(["appellant", "respondent"] as const).map((s) => (
          <button type="button" key={s} aria-pressed={side === s} className={side === s ? "mode active" : "mode"} onClick={() => setSide(s)}>
            {s === "appellant" ? "Appellant / Applicant" : "Respondent"}
          </button>
        ))}
      </fieldset>
      {start.isError && <p role="alert" className="form-error">{start.error.message}</p>}
      <button className="ink-button" disabled={start.isPending || !problems.data}>{start.isPending ? "Starting…" : "Begin moot"}</button>
    </form>
  );
}

function Arena({ session, onChange }: { session: MootSession; onChange: (s: MootSession) => void }) {
  const client = useQueryClient();
  const [text, setText] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [timing, setTiming] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!timing) return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [timing]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [session.rounds.length]);
  const submit = useMutation({
    mutationFn: () => api.submitMootRound({ sessionId: session.id, submission: text }),
    onSuccess: (s) => { setText(""); setSeconds(0); onChange(s); client.invalidateQueries({ queryKey: ["moot-sessions"] }); },
  });
  const done = session.status === "complete";
  const round = session.rounds.length + 1;
  const last = session.rounds.at(-1);
  return (
    <div className="moot-arena">
      <div className="moot-head">
        <div>
          <p className="micro">{session.side === "appellant" ? "APPELLANT / APPLICANT" : "RESPONDENT"} · {done ? "COMPLETE" : `ROUND ${round} OF ${session.totalRounds}`}</p>
          <h2>{session.title}</h2>
          <p className="micro">Issue: {session.issue}</p>
        </div>
        <aside className="moot-authorities" aria-label="Authorities">
          <p className="micro">AUTHORITIES</p>
          <ul>{session.authorities.map((a) => (
            <li key={a.sourceId} className={a.used ? "used" : ""}>{a.used ? <Check size={14} /> : <Circle size={14} />} {a.label}</li>
          ))}</ul>
        </aside>
      </div>
      {session.rounds.map((r) => (
        <section key={r.n} className="moot-round" aria-label={`Round ${r.n}`}>
          <p className="micro">ROUND {r.n} — YOUR SUBMISSION</p>
          <p>{r.submission}</p>
          <p className="micro">OPPOSING COUNSEL</p>
          <p>{r.opposing}</p>
          <p className="micro">THE BENCH ASKS</p>
          <p className="moot-bench">{r.benchQuestion}</p>
        </section>
      ))}
      {done && session.scorecard && (
        <section className="moot-score" aria-label="Scorecard">
          <p className="micro">SCORECARD · PRACTICE ASSESSMENT</p>
          <h3>{session.scorecard.band} — {session.scorecard.score}/{session.scorecard.outOf}</h3>
          {session.scorecard.items.map((i) => (
            <div key={i.label} className="moot-score-row">
              <span>{i.label}</span><span className="micro">{i.score}/{i.max}</span>
              <p className="micro">{i.feedback}</p>
            </div>
          ))}
          {session.scorecard.coaching && (
            <div className="moot-score-row">
              {session.scorecard.coaching.overall && <p>{session.scorecard.coaching.overall}</p>}
              {session.scorecard.coaching.strengths.map((x, i) => <p key={`s${i}`} className="micro">+ {x}</p>)}
              {session.scorecard.coaching.improvements.map((x, i) => <p key={`i${i}`} className="micro">− {x}</p>)}
            </div>
          )}
        </section>
      )}
      {!done && (
        <form onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
          <label>
            {last ? `Reply to the bench: “${last.benchQuestion}”` : "Your opening submission"}
            <div className="voice-field">
              <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="May it please the court…" />
              <VoiceMicButton
                disabled={submit.isPending}
                label="Dictate moot submission"
                value={text}
                onChange={setText}
                onTranscript={(spoken) => setText((prev) => appendTranscript(prev, spoken))}
              />
            </div>
          </label>
          {submit.isError && <p role="alert" className="form-error">{submit.error.message}</p>}
          <div className="moot-actions">
            <button type="button" className="ghost" onClick={() => setTiming((x) => !x)}><Timer size={16} /> {timing ? `Stop ${fmt(seconds)}` : seconds ? `Resume ${fmt(seconds)}` : "Start timer"}</button>
            <button className="ink-button" disabled={submit.isPending}>
              {submit.isPending ? "Opposing counsel is rising…" : "Submit to the bench"}
              <span className="credit-cost-badge">3 credits</span>
            </button>
          </div>
        </form>
      )}
      <div ref={end} />
    </div>
  );
}

export function MootCourt() {
  const sessions = useQuery({ queryKey: ["moot-sessions"], queryFn: api.getMootSessions });
  const client = useQueryClient();
  const [active, setActive] = useState<MootSession | null>(null);
  const del = useMutation({ mutationFn: api.deleteMootSession, onSuccess: () => client.invalidateQueries({ queryKey: ["moot-sessions"] }) });
  return (
    <div className="moot-layout">
      <div>{active ? (
        <>
          <button className="ghost" onClick={() => setActive(null)}>← New moot</button>
          <Arena key={active.id} session={active} onChange={setActive} />
        </>
      ) : <Setup onStart={setActive} />}</div>
      <aside className="moot-history" aria-label="Past moots">
        <p className="micro">YOUR MOOTS</p>
        {sessions.data?.length === 0 && <p className="micro">None yet.</p>}
        {sessions.data?.map((s) => (
          <div key={s.id} className="moot-history-row">
            <button
              className={`ghost moot-history-btn${active?.id === s.id ? " active" : ""}`}
              onClick={() => setActive(s)}
            >
              <span className="moot-history-title">{s.title}</span>
              <span className="micro moot-history-meta">
                {s.side === "appellant" ? "Appellant" : "Respondent"} ·{" "}
                {s.status === "complete"
                  ? (s.scorecard?.band.split(" ")[0] ?? "Complete")
                  : `${s.rounds.length}/${s.totalRounds} rounds`}
              </span>
            </button>
            <button
              className="ghost moot-history-del"
              aria-label="Delete moot"
              onClick={() => {
                del.mutate(s.id);
                if (active?.id === s.id) setActive(null);
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </aside>
    </div>
  );
}
