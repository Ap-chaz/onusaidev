import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { api } from "@/services/api";
import { ErrorState, Loading } from "../common";
import { whenTime } from "./shared";

export function Overview() {
  const q = useQuery({ queryKey: ["lec-overview"], queryFn: api.getLecturerOverview });
  if (q.isLoading) return <Loading label="Loading your overview…" />;
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const o = q.data;
  if (!o) return null;
  return (
    <div>
      <div className="kpi-strip">
        <div className="kpi"><span className="micro">CLASSES</span><strong>{o.classes}</strong></div>
        <div className="kpi"><span className="micro">STUDENTS</span><strong>{o.students}</strong></div>
        <div className="kpi"><span className="micro">TO MARK</span><strong>{o.awaitingMarking}</strong></div>
        <div className="kpi"><span className="micro">OPEN FLAGS</span><strong>{o.openFlags}</strong></div>
      </div>
      <h2 className="section-title">Needs your attention</h2>
      {o.needsAttention.length ? (
        <ul className="attention-list">{o.needsAttention.map((n) => <li key={n.text}><AlertTriangle size={16} /><Link to="/app/lecturer" search={{ tab: n.tab as never }}>{n.text}</Link></li>)}</ul>
      ) : <p className="muted">All caught up.</p>}
      <h2 className="section-title">Recent activity</h2>
      <ul className="history-list">{o.recent.map((r) => <li key={r.text}><span className="micro">{whenTime(r.at)}</span> {r.text}</li>)}</ul>
      <p className="micro">Demo activity. By default you see class-level figures; names appear only for students who chose to share their data.</p>
    </div>
  );
}
