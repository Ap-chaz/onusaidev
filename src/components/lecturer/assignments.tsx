import { useState } from "react";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { BellRing, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import { briefQuery, unitQuery } from "@/lib/onus";
import type { LatePolicy, LecturerAssignment } from "@/types/api";
import { ErrorState, Loading, Modal } from "../common";
import { ClassSelect, Empty, fromLocalInput, toLocalInput, useClasses, whenTime } from "./shared";

const LATE: Record<LatePolicy, string> = { closed: "Closed after due time", penalty10: "10% penalty per day", open: "Accepted without penalty" };

export function Assignments() {
  const list = useQuery({ queryKey: ["lec-assignments"], queryFn: api.getLecturerAssignments });
  const classes = useClasses();
  const client = useQueryClient();
  const [edit, setEdit] = useState<LecturerAssignment | "new" | null>(null);
  const [filter, setFilter] = useState("all");
  const [notice, setNotice] = useState("");
  const [del, setDel] = useState<LecturerAssignment | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: ["lec-assignments"] });
  const dup = useMutation({ mutationFn: api.duplicateLecturerAssignment, onSuccess: refresh });
  const remove = useMutation({ mutationFn: api.deleteLecturerAssignment, onSuccess: async () => { setDel(null); await refresh(); } });
  const nudge = useMutation({ mutationFn: api.nudgeAssignment, onSuccess: async (r) => { setNotice(`Reminder sent to ${r.notified} students.`); await refresh(); } });
  if (list.isLoading || classes.isLoading) return <Loading label="Loading assignments…" />;
  if (list.isError) return <ErrorState error={list.error} retry={() => list.refetch()} />;
  const cls = classes.data ?? [];
  const items = (list.data ?? []).filter((a) => filter === "all" || a.classId === filter);
  return (
    <div>
      <div className="flash-head"><span className="micro">{items.length} ASSIGNMENTS</span><button className="ghost" onClick={() => setEdit("new")} disabled={!cls.length}><Plus size={15} /> New assignment</button></div>
      <div className="admin-filters"><ClassSelect classes={cls} value={filter} onChange={setFilter} all label="Filter by class" /></div>
      {notice && <p role="status" className="micro">{notice}</p>}
      {!items.length && <Empty title="No assignments here yet">Create one to set readings, a past question and a due date.</Empty>}
      {items.map((a) => {
        const p = a.progress;
        const pct = p.total ? Math.round((p.completed / p.total) * 100) : 0;
        return (
          <article className="paper-card" key={a.id}>
            <span className="micro">{cls.find((c) => c.id === a.classId)?.name.toUpperCase()} · {a.status === "draft" ? "DRAFT" : `DUE ${whenTime(a.dueAt).toUpperCase()}`}</span>
            <h2>{a.title}</h2>
            {a.instructions && <p className="muted">{a.instructions}</p>}
            {a.status === "published" && (
              <>
                <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${a.title} completion`}><span style={{ width: `${pct}%` }} /></div>
                <p className="micro">{p.started} started · {p.completed} of {p.total} completed{p.overdue ? ` · ${p.overdue} overdue` : ""}{a.nudgedAt ? ` · reminded ${whenTime(a.nudgedAt)}` : ""}</p>
              </>
            )}
            <p className="micro">Late policy: {LATE[a.latePolicy]}</p>
            <div className="admin-filters">
              <button className="ghost" onClick={() => setEdit(a)}><Pencil size={14} /> Edit</button>
              <button className="ghost" disabled={dup.isPending} onClick={() => dup.mutate(a.id)}><Copy size={14} /> Duplicate</button>
              {a.status === "published" && <button className="ghost" disabled={nudge.isPending} onClick={() => nudge.mutate(a.id)}><BellRing size={14} /> Nudge students</button>}
              <button className="ghost" onClick={() => setDel(a)}><Trash2 size={14} /> Delete</button>
            </div>
          </article>
        );
      })}
      {(dup.isError || nudge.isError || remove.isError) && <p role="alert" className="form-error">{(dup.error ?? nudge.error ?? remove.error)?.message}</p>}
      {edit && <AssignmentForm initial={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await refresh(); }} defaultClass={filter !== "all" ? filter : (cls.find((c) => !c.archived)?.id ?? "")} />}
      {del && <Modal title="Delete assignment?" onClose={() => setDel(null)}><p>“{del.title}” will be removed for the class. This can't be undone.</p><button className="ink-button" disabled={remove.isPending} onClick={() => remove.mutate(del.id)}>Delete</button></Modal>}
    </div>
  );
}

function AssignmentForm({ initial, onClose, onSaved, defaultClass }: { initial: LecturerAssignment | null; onClose: () => void; onSaved: () => void; defaultClass: string }) {
  const { data: units } = useSuspenseQuery(unitQuery);
  const { data: briefs } = useSuspenseQuery(briefQuery);
  const papers = useQuery({ queryKey: ["papers"], queryFn: api.getPastPapers });
  const classes = useClasses();
  const [unit, setUnit] = useState(initial?.unitId ?? "contract");
  const [picked, setPicked] = useState<string[]>(initial?.caseIds ?? []);
  const [classId, setClassId] = useState(initial?.classId ?? defaultClass);
  const save = useMutation({ mutationFn: api.saveLecturerAssignment, onSuccess: onSaved });
  const lines = (v: FormDataEntryValue | null) => String(v ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  const submit = (status: "draft" | "published") => (e: React.MouseEvent<HTMLButtonElement>) => {
    const form = e.currentTarget.form;
    if (!form?.reportValidity()) return;
    const f = new FormData(form);
    save.mutate({ id: initial?.id, classId, title: String(f.get("title")), instructions: String(f.get("instructions")), unitId: unit, caseIds: picked, statutes: lines(f.get("statutes")), readingList: lines(f.get("reading")), pastPaperId: String(f.get("paper")) || undefined, dueAt: fromLocalInput(String(f.get("due"))), releaseAt: fromLocalInput(String(f.get("release"))), latePolicy: String(f.get("late")) as LatePolicy, status });
  };
  return (
    <Modal title={initial ? "Edit assignment" : "New assignment"} onClose={onClose}>
      <form onSubmit={(e) => e.preventDefault()}>
        <label>Class<ClassSelect classes={classes.data ?? []} value={classId} onChange={setClassId} /></label>
        <label>Title<input name="title" required defaultValue={initial?.title} placeholder="Week 7: Vitiating factors" /></label>
        <label>Instructions<textarea name="instructions" rows={3} defaultValue={initial?.instructions} /></label>
        <label>Unit<select value={unit} onChange={(e) => { setUnit(e.target.value); setPicked([]); }}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        <fieldset><legend>Cases to read</legend>
          {briefs.filter((b) => b.unitId === unit).map((b) => <label key={b.id} className="checkbox-label"><input type="checkbox" checked={picked.includes(b.id)} onChange={() => setPicked(picked.includes(b.id) ? picked.filter((x) => x !== b.id) : [...picked, b.id])} /> {b.caseName}</label>)}
        </fieldset>
        <label>Statutes (one per line)<textarea name="statutes" rows={2} defaultValue={initial?.statutes.join("\n")} /></label>
        <label>Extra reading list (one per line)<textarea name="reading" rows={2} defaultValue={initial?.readingList.join("\n")} /></label>
        <label>Past question (optional)<select name="paper" defaultValue={initial?.pastPaperId ?? ""}><option value="">None</option>{papers.data?.filter((p) => p.unitId === unit).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
        <div className="form-row">
          <label>Release<input name="release" type="datetime-local" required defaultValue={toLocalInput(initial?.releaseAt ?? new Date().toISOString())} /></label>
          <label>Due<input name="due" type="datetime-local" required defaultValue={initial ? toLocalInput(initial.dueAt) : toLocalInput(new Date(Date.now() + 7 * 86_400_000).toISOString())} /></label>
        </div>
        <label>Late submissions<select name="late" defaultValue={initial?.latePolicy ?? "closed"}>{(Object.keys(LATE) as LatePolicy[]).map((k) => <option key={k} value={k}>{LATE[k]}</option>)}</select></label>
        {save.isError && <p role="alert" className="form-error">{save.error.message}</p>}
        <div className="admin-filters">
          <button type="button" className="ghost" disabled={save.isPending} onClick={submit("draft")}>Save as draft</button>
          <button type="button" className="ink-button" disabled={save.isPending} onClick={submit("published")}>{save.isPending ? "Saving…" : "Publish to class"}</button>
        </div>
      </form>
    </Modal>
  );
}
