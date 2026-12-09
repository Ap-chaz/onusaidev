import { useState } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Archive, Copy, Plus, RefreshCw } from "lucide-react";
import { api } from "@/services/api";
import { unitQuery } from "@/lib/onus";
import type { LecturerClass } from "@/types/api";
import { ErrorState, Loading, Modal } from "../common";
import { Empty, useClasses, whenTime } from "./shared";

export function Classes() {
  const { data: units } = useSuspenseQuery(unitQuery);
  const list = useClasses();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string>("");
  const [confirm, setConfirm] = useState<{ cls: LecturerClass; id: string } | null>(null);
  const [copied, setCopied] = useState("");
  const refresh = () => client.invalidateQueries({ queryKey: ["lec-classes"] });
  const create = useMutation({ mutationFn: api.createClass, onSuccess: async () => { setOpen(false); await refresh(); } });
  const patch = useMutation({ mutationFn: (v: { id: string; d: { archived?: boolean; rotateCode?: boolean } }) => api.updateClass(v.id, v.d), onSuccess: refresh });
  const student = useMutation({ mutationFn: (v: { c: string; s: string; a: "mute" | "unmute" | "remove" }) => api.setStudent(v.c, v.s, v.a), onSuccess: async () => { setConfirm(null); await refresh(); } });
  if (list.isLoading) return <Loading label="Loading classes…" />;
  if (list.isError) return <ErrorState error={list.error} retry={() => list.refetch()} />;
  const all = list.data ?? [];
  const cur = all.find((c) => c.id === sel) ?? all.find((c) => !c.archived) ?? all[0];
  return (
    <div>
      <div className="flash-head"><span className="micro">{all.filter((c) => !c.archived).length} ACTIVE CLASSES</span><button className="ghost" onClick={() => setOpen(true)}><Plus size={15} /> New class</button></div>
      {!all.length && <Empty title="No classes yet">Create a class and share the join code with your students.</Empty>}
      <div className="admin-filters">{all.map((c) => <button key={c.id} className={c.id === cur?.id ? "ink-button" : "ghost"} onClick={() => setSel(c.id)}>{c.name}{c.archived ? " (archived)" : ""}</button>)}</div>
      {cur && (
        <article className="paper-card">
          <span className="micro">{units.find((u) => u.id === cur.unitId)?.name?.toUpperCase()} · {cur.students.length} STUDENTS</span>
          <h2>{cur.name}</h2>
          <p>Join code <strong className="mono">{cur.joinCode}</strong>{" "}
            <button className="ghost" aria-label="Copy join code" onClick={() => { void navigator.clipboard?.writeText(cur.joinCode); setCopied(cur.id); }}><Copy size={14} /> {copied === cur.id ? "Copied" : "Copy"}</button>{" "}
            <button className="ghost" disabled={patch.isPending} onClick={() => patch.mutate({ id: cur.id, d: { rotateCode: true } })}><RefreshCw size={14} /> New code</button>{" "}
            <button className="ghost" disabled={patch.isPending} onClick={() => patch.mutate({ id: cur.id, d: { archived: !cur.archived } })}><Archive size={14} /> {cur.archived ? "Restore" : "Archive"}</button></p>
          <p className="micro" role="note">Privacy: {cur.students.filter((s) => s.sharesData).length} of {cur.students.length} students chose to share their name with you. The rest appear as anonymous labels and only count in class-level figures.</p>
          {!cur.students.length ? <p className="muted">No students have joined yet.</p> : (
            <div className="table-scroll"><table className="data-table stack-table">
              <thead><tr><th>Student</th><th>Mastery</th><th>Last active</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>{cur.students.map((s) => (
                <tr key={s.id}><td data-label="Student">{s.label}{!s.sharesData && <span className="neutral-badge"> anonymous</span>}{s.email && <><br /><span className="micro">{s.email}</span></>}</td>
                  <td className="mono" data-label="Mastery">{s.sharesData ? `${s.masteryPct}%` : "class-level only"}</td><td className="mono" data-label="Last active">{whenTime(s.lastActiveAt)}</td><td data-label="Status">{s.status === "muted" ? "Muted" : "Active"}</td>
                  <td data-label="Actions"><button className="ghost" onClick={() => student.mutate({ c: cur.id, s: s.id, a: s.status === "muted" ? "unmute" : "mute" })}>{s.status === "muted" ? "Unmute" : "Mute"}</button> <button className="ghost" onClick={() => setConfirm({ cls: cur, id: s.id })}>Remove</button></td></tr>))}</tbody>
            </table></div>
          )}
        </article>
      )}
      {(patch.isError || student.isError) && <p role="alert" className="form-error">{(patch.error ?? student.error)?.message}</p>}
      {open && (
        <Modal title="New class" onClose={() => setOpen(false)}>
          <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); create.mutate({ name: String(f.get("name")), unitId: String(f.get("unit")) }); }}>
            <label>Class name<input name="name" required placeholder="LLB 2 Torts (Moi)" /></label>
            <label>Unit<select name="unit">{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            {create.isError && <p role="alert" className="form-error">{create.error.message}</p>}
            <button className="ink-button" disabled={create.isPending}>{create.isPending ? "Creating…" : "Create class"}</button>
          </form>
        </Modal>
      )}
      {confirm && (
        <Modal title="Remove student?" onClose={() => setConfirm(null)}>
          <p>This removes the student from {confirm.cls.name}. They can rejoin with the join code.</p>
          <button className="ink-button" disabled={student.isPending} onClick={() => student.mutate({ c: confirm.cls.id, s: confirm.id, a: "remove" })}>Remove student</button>
        </Modal>
      )}
    </div>
  );
}
