import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";

export function Progress() {
  const p = useQuery({ queryKey: ["progress"], queryFn: api.getProgress });
  if (p.isLoading) return <p className="micro">Loading progress…</p>;
  if (p.isError) return <p role="alert" className="form-error">{p.error.message}</p>;
  const d = p.data;
  if (!d) return null;
  const kpis = [["Cases Studied", d.casesStudied], ["Quiz Accuracy", `${d.quizAccuracy}%`], ["Active Streak", `${d.streakDays} ${d.streakDays === 1 ? "day" : "days"}`], ["Due Flashcards", d.dueFlashcards]] as const;
  return (
    <div>
      <div className="kpi-strip">{kpis.map(([k, v]) => <div key={k} className="kpi"><span className="micro">{k.toUpperCase()}</span><strong>{v}</strong></div>)}</div>
      <h2 className="section-title">Topic mastery by unit</h2>
      <div className="mastery">
        {d.units.map((u) => {
          const notStarted = u.status === "not_started";
          const s = u.signals;
          return (
            <div key={u.unitId} className="mastery-row">
              <div><span>{u.name}</span>{u.weak && <span className="weak-tag">Weak topic</span>}</div>
              <div className="bar" role="progressbar" aria-valuenow={notStarted ? 0 : u.mastery} aria-valuemin={0} aria-valuemax={100} aria-label={`${u.name} mastery`}><span style={{ width: `${notStarted ? 0 : u.mastery}%` }} className={u.weak ? "weak" : ""} /></div>
              <span className="mono">{notStarted ? "Not started" : `${u.mastery}%`}</span>
              {s && !notStarted && <span className="micro">{s.quizAttempts} quiz answers · {s.cardsReviewed}/{s.cardsTotal} cards reviewed · {s.briefsStudied}/{s.briefsTotal} briefs</span>}
              {u.weak && <Link className="ghost" to="/app/practice" search={{ tab: "quizzes", unit: u.unitId, paper: "" }}>Revise weak topic</Link>}
            </div>
          );
        })}
      </div>
      <p className="micro">Mastery combines your quiz accuracy, how well your flashcards are retained, and the case briefs you have studied. A unit shows “Not started” until you do any of these.</p>
    </div>
  );
}
