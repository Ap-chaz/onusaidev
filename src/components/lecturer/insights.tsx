import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";
import { ErrorState, Loading } from "../common";
import { ClassSelect, useClasses } from "./shared";

export function ClassInsightsView() {
  const classes = useClasses();
  const [cls, setCls] = useState("all");
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ["lec-insights", cls, days], queryFn: () => api.getClassInsights(cls, days) });
  if (classes.isLoading || q.isLoading) return <Loading label="Loading insights…" />;
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const d = q.data;
  if (!d) return null;
  return (
    <div className="insights">
      <div className="admin-filters">
        <ClassSelect classes={classes.data ?? []} value={cls} onChange={setCls} all label="Class" />
        <select aria-label="Date range" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select>
      </div>
      <div className="kpi-strip">
        <div className="kpi"><span className="micro">ACTIVE STUDENTS</span><strong>{d.studentsActive}/{d.studentsTotal}</strong></div>
        <div className="kpi"><span className="micro">WEAKEST TOPIC</span><strong className="small">{[...d.topics].sort((a, b) => a.masteryPct - b.masteryPct)[0]?.topic ?? "–"}</strong></div>
      </div>
      <h2 className="section-title">Mastery by topic</h2>
      <div className="mastery">{d.topics.map((t) => <div key={t.topic} className="mastery-row"><span>{t.topic}</span><div className="bar" role="progressbar" aria-valuenow={t.masteryPct} aria-valuemin={0} aria-valuemax={100} aria-label={`${t.topic} mastery`}><span style={{ width: `${t.masteryPct}%` }} /></div><span className="mono">{t.masteryPct}%</span></div>)}</div>
      <h2 className="section-title">Most-missed questions</h2>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Question</th><th>Missed</th><th>Attempts</th></tr></thead><tbody>{d.missedQuestions.map((m) => <tr key={m.question}><td>{m.question}</td><td className="mono">{m.missRate}%</td><td className="mono">{m.attempts}</td></tr>)}</tbody></table></div>
      <h2 className="section-title">Authorities students cite wrongly</h2>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Cited as</th><th>Correct position</th><th>Times</th></tr></thead><tbody>{d.wrongAuthorities.map((w) => <tr key={w.authority}><td>{w.authority}</td><td>{w.correct}</td><td className="mono">{w.count}</td></tr>)}</tbody></table></div>
      <h2 className="section-title">Corpus gaps (“Not Found”)</h2>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Query</th><th>Asked</th></tr></thead><tbody>{d.corpusGaps.map((u) => <tr key={u.query}><td>{u.query}</td><td className="mono">{u.count}×</td></tr>)}</tbody></table></div>
      <h2 className="section-title">Engagement</h2>
      <div className="trend" role="img" aria-label={`Active students over time, latest ${d.engagement.at(-1)?.active ?? 0}`}>
        {d.engagement.map((e) => <div className="trend-col" key={e.day} title={`${e.day}: ${e.active}`}><span style={{ height: `${(e.active / Math.max(1, d.studentsTotal)) * 100}%` }} /><small>{e.day}</small></div>)}
      </div>
      <table className="visually-hidden"><caption>Active students per period</caption><tbody>{d.engagement.map((e) => <tr key={e.day}><td>{e.day}</td><td>{e.active}</td></tr>)}</tbody></table>
      <p className="micro">Demo figures, shown at class level only. Individual students are never identified here.</p>
    </div>
  );
}
