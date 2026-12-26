import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { api } from "@/services/api";
import { UnitSelector } from "../layout/tabs";
import { SourceCard } from "../tutor/source-card";
import { appendTranscript, VoiceMicButton } from "../ui/voice-input";

const UNITS = [
  { id: "all", label: "All units" }, { id: "torts", label: "Torts" }, { id: "contract", label: "Contract" },
  { id: "social-foundations", label: "Social Foundations" }, { id: "constitutional", label: "Constitutional" },
  { id: "legal-systems", label: "Legal Systems" }, { id: "criminal", label: "Criminal Law" },
];
export function Quizzes({ unit, onUnit }: { unit: string; onUnit: (u: string) => void }) {
  const quiz = useQuery({ queryKey: ["quiz", unit], queryFn: () => api.getQuiz(unit) });
  const [i, setI] = useState(0);
  const [pick, setPick] = useState("");
  const [text, setText] = useState("");
  const [score, setScore] = useState({ right: 0, total: 0 });
  const client = useQueryClient();
  useEffect(() => { setI(0); setPick(""); setText(""); setScore({ right: 0, total: 0 }); }, [unit]);
  const q = quiz.data?.[i];
  const submit = useMutation({
    mutationFn: api.submitQuiz,
    onSuccess: (res) => {
      setScore((s) => ({ right: s.right + (res.correct ? 1 : 0), total: s.total + 1 }));
      client.invalidateQueries({ queryKey: ["progress"] });
    },
  });
  function next() {
    submit.reset(); setPick(""); setText(""); setI((n) => n + 1);
  }
  const res = submit.data;
  return (
    <div className="quiz">
      <UnitSelector
        units={UNITS.filter((u) => u.id !== "all")}
        value={unit}
        onChange={onUnit}
        allLabel="All units"
        label="Quiz unit"
        inlineCount={3}
      />
      {quiz.isLoading && <p className="micro">Loading questions…</p>}
      {quiz.isError && <p role="alert" className="form-error">{quiz.error.message}</p>}
      {quiz.data && quiz.data.length === 0 && (
        <div className="empty-state">
          <h2>No questions here yet</h2>
          <p>There are no verified quiz questions for this unit yet. Try another unit, or study this unit&apos;s case briefs in the meantime.</p>
        </div>
      )}
      {quiz.data && quiz.data.length > 0 && !q && (
        <div className="empty-state">
          <h2>Round complete</h2>
          <p>You answered {score.right} of {score.total} correctly. Your accuracy is logged in Revision &amp; Progress.</p>
          <button className="ghost" onClick={() => { setI(0); setScore({ right: 0, total: 0 }); }}>Try again</button>
        </div>
      )}
      {q && (
        <article className="quiz-card">
          <span className="micro">{q.topic.toUpperCase()} · QUESTION {i + 1} OF {quiz.data?.length} · {q.type === "mcq" ? "MULTIPLE CHOICE" : "SHORT WRITTEN"}</span>
          <h2>{q.prompt}</h2>
          {q.type === "mcq" ? (
            <div className="quiz-options" role="radiogroup" aria-label="Answer options">
              {q.options?.map((o) => (
                <button key={o.id} role="radio" aria-checked={pick === o.id} disabled={!!res} className={`quiz-option ${pick === o.id ? "picked" : ""}`} onClick={() => setPick(o.id)}>
                  <span className="mono">{o.id.toUpperCase()}</span> {o.text}
                </button>
              ))}
            </div>
          ) : (
            <div className="voice-field">
              <textarea rows={4} value={text} disabled={!!res} onChange={(e) => setText(e.target.value)} placeholder="Answer in one or two sentences…" />
              <VoiceMicButton
                disabled={!!res || submit.isPending}
                label="Dictate quiz answer"
                value={text}
                onChange={setText}
                onTranscript={(spoken) => setText((prev) => appendTranscript(prev, spoken))}
              />
            </div>
          )}
          {!res && (
            <button className="ink-button" disabled={submit.isPending || (q.type === "mcq" ? !pick : text.trim().length < 5)} onClick={() => submit.mutate({ questionId: q.id, ...(q.type === "mcq" ? { optionId: pick } : { answerText: text }) })}>
              {submit.isPending ? "Checking…" : "Check answer"}
            </button>
          )}
          {submit.isError && <p role="alert" className="form-error">{submit.error.message}</p>}
          {res && (
            <div className={`quiz-result ${res.correct ? "right" : "wrong"}`} role="status">
              <p>{res.correct ? <Check size={16} /> : <X size={16} />} <strong>{res.correct ? "Correct" : "Not quite"}</strong>{!res.correct && ` — expected: ${res.expected}`}</p>
              {res.feedback && <p>{res.feedback}</p>}
              <p>{res.explanation}</p>
              <SourceCard source={res.source} />
              <button className="ghost" onClick={next}>{i + 1 < (quiz.data?.length ?? 0) ? "Next question" : "Finish round"}</button>
            </div>
          )}
        </article>
      )}
      <p className="micro">Score this round: {score.right}/{score.total}. Accuracy is logged to your progress dashboard.</p>
    </div>
  );
}
