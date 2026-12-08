import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { api } from "@/services/api";
import type { UserRole } from "@/types/api";
import { ErrorState, Loading } from "../common";
import { FlagQueue } from "./flag-queue";

export function SyncLog() {
  const log = useQuery({ queryKey: ["sync"], queryFn: api.getSyncLog });
  return (
    <section>
      <h2 className="section-title">Daily Kenya Law sync log</h2>
      <table className="data-table">
        <thead><tr><th>Run</th><th>Status</th><th>Added</th><th>Updated</th><th>Note</th></tr></thead>
        <tbody>{log.data?.map((l) => <tr key={l.id}><td className="mono">{l.ranAt.slice(0, 16).replace("T", " ")}</td><td>{l.status}</td><td className="mono">{l.added}</td><td className="mono">{l.updated}</td><td>{l.note}</td></tr>)}</tbody>
      </table>
      {log.isError && <p role="alert" className="form-error">{log.error.message}</p>}
      <p className="micro">Demo job log: no live sync is running.</p>
    </section>
  );
}
export function EvalPanel() {
  const ev = useQuery({ queryKey: ["eval"], queryFn: api.getEval });
  const client = useQueryClient();
  const run = useMutation({ mutationFn: api.runEval, onSuccess: (d) => client.setQueryData(["eval"], d) });
  if (ev.isLoading) return <Loading label="Loading eval suite…" />;
  if (ev.isError) return <ErrorState error={ev.error} retry={() => ev.refetch()} />;
  const d = ev.data;
  if (!d) return null;
  return (
    <div>
      <div className="kpi-strip">
        <div className="kpi"><span className="micro">VERIFIED ACCURACY</span><strong>{Math.round(d.passRate)}%</strong></div>
        <div className="kpi"><span className="micro">PASSED</span><strong>{d.passed}/{d.total}</strong></div>
        <div className="kpi"><span className="micro">LAST RUN</span><strong className="small">{d.ranAt.slice(0, 16).replace("T", " ")}</strong></div>
        <div className="kpi"><button className="ghost" disabled={run.isPending} onClick={() => run.mutate()}><RefreshCw size={15} className={run.isPending ? "spin" : ""} /> {run.isPending ? "Running…" : "Re-run eval"}</button></div>
      </div>
      <p className="micro">The suite runs the demo answer engine against known questions, refusal checks and three deliberate coverage gaps.</p>
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th>Question</th><th>Expected</th><th>Actual</th><th>Result</th></tr></thead>
          <tbody>{d.results.map((r) => <tr key={r.id}><td>{r.question}{r.origin === "flag" && <span className="neutral-badge"> from flag</span>}</td><td className="mono">{r.expected}</td><td className="mono">{r.actual}</td><td><span className={r.passed ? "pass" : "fail"}>{r.passed ? "Pass" : "Fail"}</span></td></tr>)}</tbody>
        </table>
      </div>
      <h2 className="section-title">Flagged answer queue</h2>
      <FlagQueue allowEval />
    </div>
  );
}
export function UsersPanel() {
  const users = useQuery({ queryKey: ["users"], queryFn: api.getUsers });
  const client = useQueryClient();
  const update = useMutation({ mutationFn: (v: { id: string; role?: UserRole; status?: "active" | "suspended" }) => api.updateUser(v.id, { ...(v.role ? { role: v.role } : {}), ...(v.status ? { status: v.status } : {}) }), onSuccess: () => client.invalidateQueries({ queryKey: ["users"] }) });
  if (users.isLoading) return <Loading label="Loading users…" />;
  if (users.isError) return <ErrorState error={users.error} retry={() => users.refetch()} />;
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead><tr><th>Name</th><th>Institution</th><th>Role</th><th>Status</th></tr></thead>
        <tbody>{users.data?.map((u) => (
          <tr key={u.id}><td>{u.name}<br /><span className="micro">{u.email}</span></td><td>{u.institution}</td>
            <td><select aria-label={`Role for ${u.name}`} value={u.role} onChange={(e) => update.mutate({ id: u.id, role: e.target.value as UserRole })}><option value="student">Student</option><option value="lecturer">Lecturer</option><option value="admin">Admin</option></select></td>
            <td><button className="ghost" onClick={() => update.mutate({ id: u.id, status: u.status === "active" ? "suspended" : "active" })}>{u.status === "active" ? "Active · Suspend" : "Suspended · Restore"}</button></td></tr>))}</tbody>
      </table>
      {update.isError && <p role="alert" className="form-error">{update.error.message}</p>}
    </div>
  );
}
export function UsagePanel() {
  const u = useQuery({ queryKey: ["usage"], queryFn: api.getUsage });
  if (u.isLoading) return <Loading label="Loading usage…" />;
  if (u.isError) return <ErrorState error={u.error} retry={() => u.refetch()} />;
  const d = u.data;
  if (!d) return null;
  const max = Math.max(...d.daily.map((x) => x.queries));
  const total = d.daily.reduce((n, x) => n + x.queries, 0);
  return (
    <div>
      <div className="kpi-strip">
        <div className="kpi"><span className="micro">QUERIES (14 DAYS)</span><strong>{total}</strong></div>
        <div className="kpi"><span className="micro">CACHE HIT RATE</span><strong>{d.cacheHitRate}%</strong></div>
        <div className="kpi"><span className="micro">EST. AI COST SAVED</span><strong>KES {d.estimatedSavingsKes}</strong></div>
      </div>
      <h2 className="section-title">Daily query volume</h2>
      <div className="daily-bars" role="img" aria-label="Daily query volume with cached share">
        {d.daily.map((x) => <div key={x.date} className="daily-col" title={`${x.date}: ${x.queries} queries, ${x.cached} cached`}><span className="cached" style={{ height: `${(x.cached / max) * 100}%` }} /><span className="fresh" style={{ height: `${((x.queries - x.cached) / max) * 100}%` }} /><small>{x.date.slice(8)}</small></div>)}
      </div>
      <p className="micro">Dark = cached answers (no model call), light = fresh. Illustrative demo figures.</p>
      <h2 className="section-title">Per-user rate limits</h2>
      <table className="data-table"><thead><tr><th>User</th><th>Used today</th><th>Status</th></tr></thead>
        <tbody>{d.rateLimits.map((r) => <tr key={r.userId}><td>{r.name}</td><td className="mono">{r.used}/{r.limit}</td><td>{r.used / r.limit > 0.85 ? "Near limit" : "OK"}</td></tr>)}</tbody></table>
    </div>
  );
}
