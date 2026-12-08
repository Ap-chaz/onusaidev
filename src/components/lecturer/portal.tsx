import { useState } from "react";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "@/services/api";
import { briefQuery, unitQuery } from "@/lib/onus";
import { Modal } from "../common";
import { ReviewedBadge } from "../tutor/source-card";
import { FlagQueue } from "../admin/flag-queue";

export function Assignments() {
  const { data: units } = useSuspenseQuery(unitQuery);
  const { data: briefs } = useSuspenseQuery(briefQuery);
  const list = useQuery({ queryKey: ["assignments"], queryFn: api.getAssignments });
  const papers = useQuery({ queryKey: ["papers"], queryFn: api.getPastPapers });
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [unit, setUnit] = useState("contract");
  const [picked, setPicked] = useState<string[]>([]);
  const create = useMutation({ mutationFn: api.createAssignment, onSuccess: () => { setOpen(false); setPicked([]); client.invalidateQueries({ queryKey: ["assignments"] }); } });
  const name = (id: string) => briefs.find((b) => b.id === id)?.caseName ?? id;
  return (
    <div>
      <div className="flash-head"><span className="micro">{list.data?.length ?? 0} ASSIGNMENTS</span><button className="ghost" onClick={() => setOpen(true)}><Plus size={15} /> New weekly assignment</button></div>
      {list.isError && <p role="alert" className="form-error">{list.error.message}</p>}
      {list.data?.map((a) => (
        <article className="paper-card" key={a.id}>
          <span className="micro">{a.className.toUpperCase()} · DUE {a.dueDate}</span>
          <h2>{a.title}</h2>
          <p className="muted">{units.find((u) => u.id === a.unitId)?.name} · Cases: {a.caseIds.map(name).join("; ") || "none"}{a.pastPaperId ? ` · Question: ${papers.data?.find((p) => p.id === a.pastPaperId)?.title ?? a.pastPaperId}` : ""}</p>
        </article>
      ))}
      {open && (
        <Modal title="New reading assignment" onClose={() => setOpen(false)}>
          <form onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            create.mutate({ className: String(f.get("class")), title: String(f.get("title")), unitId: unit, caseIds: picked, dueDate: String(f.get("due")), ...(f.get("paper") ? { pastPaperId: String(f.get("paper")) } : {}) });
          }}>
            <label>Class / cohort<input name="class" required defaultValue="LLB 3 Contract (UoN)" /></label>
            <label>Title<input name="title" required placeholder="Week 7: Vitiating factors" /></label>
            <div className="form-row">
              <label>Unit<select value={unit} onChange={(e) => { setUnit(e.target.value); setPicked([]); }}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
              <label>Due date<input name="due" type="date" required /></label>
            </div>
            <fieldset><legend>Cases to read</legend>
              {briefs.filter((b) => b.unitId === unit).map((b) => <label key={b.id} className="checkbox-label"><input type="checkbox" checked={picked.includes(b.id)} onChange={() => setPicked(picked.includes(b.id) ? picked.filter((x) => x !== b.id) : [...picked, b.id])} /> {b.caseName}</label>)}
            </fieldset>
            <label>Past question (optional)<select name="paper"><option value="">None</option>{papers.data?.filter((p) => p.unitId === unit).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
            {create.isError && <p role="alert" className="form-error">{create.error.message}</p>}
            <button className="ink-button" disabled={create.isPending}>{create.isPending ? "Saving…" : "Assign to class"}</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
export function Insights() {
  const a = useQuery({ queryKey: ["analytics"], queryFn: api.getAnalytics });
  if (a.isLoading) return <p className="micro">Loading insights…</p>;
  if (a.isError) return <p role="alert" className="form-error">{a.error.message}</p>;
  if (!a.data) return null;
  return (
    <div className="insights">
      <h2 className="section-title">Topics students miss most</h2>
      <div className="mastery">{a.data.topics.map((t) => <div key={t.topic} className="mastery-row"><span>{t.topic}</span><div className="bar" role="progressbar" aria-valuenow={t.missRate} aria-valuemin={0} aria-valuemax={100} aria-label={`${t.topic} miss rate`}><span className="weak" style={{ width: `${t.missRate}%` }} /></div><span className="mono">{t.missRate}% missed</span></div>)}</div>
      <h2 className="section-title">Cases most often missed</h2>
      <table className="data-table"><thead><tr><th>Case</th><th>Misses in quizzes / IRAC</th></tr></thead><tbody>{a.data.cases.map((c) => <tr key={c.caseName}><td>{c.caseName}</td><td className="mono">{c.misses}</td></tr>)}</tbody></table>
      <h2 className="section-title">Unanswered (“Not Found”) queries</h2>
      <table className="data-table"><thead><tr><th>Query</th><th>Asked</th></tr></thead><tbody>{a.data.unanswered.map((u) => <tr key={u.query}><td>{u.query}</td><td className="mono">{u.count}×</td></tr>)}</tbody></table>
      <p className="micro">Demo analytics: seeded figures plus unanswered questions from this browser's chats. Use them to decide what to clarify in class.</p>
    </div>
  );
}
export function Endorsements() {
  const { data: briefs } = useSuspenseQuery(briefQuery);
  const client = useQueryClient();
  const endorse = useMutation({ mutationFn: ({ id, on }: { id: string; on: boolean }) => api.endorseBrief(id, on), onSuccess: () => { client.invalidateQueries({ queryKey: ["briefs"] }); client.invalidateQueries({ queryKey: ["saved"] }); } });
  return (
    <div>
      <h2 className="section-title">Brief endorsement</h2>
      {briefs.map((b) => (
        <article className="paper-card row" key={b.id}>
          <div><h2>{b.caseName}</h2><p className="mono muted">{b.citation}</p><ReviewedBadge by={b.reviewedBy} /></div>
          <button className="ghost" disabled={endorse.isPending} onClick={() => endorse.mutate({ id: b.id, on: !b.reviewedBy })}>{b.reviewedBy ? "Withdraw endorsement" : "Approve brief"}</button>
        </article>
      ))}
      {endorse.isError && <p role="alert" className="form-error">{endorse.error.message}</p>}
      <h2 className="section-title">Flagged student answers</h2>
      <FlagQueue />
    </div>
  );
}
