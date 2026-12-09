import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pin, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { LecturerSettings } from "@/types/api";
import { ErrorState, Loading } from "../common";
import { ClassSelect, Empty, useClasses, whenTime } from "./shared";

export function Announcements() {
  const list = useQuery({ queryKey: ["lec-ann"], queryFn: api.getAnnouncements });
  const classes = useClasses();
  const client = useQueryClient();
  const [cls, setCls] = useState("");
  const refresh = () => client.invalidateQueries({ queryKey: ["lec-ann"] });
  const create = useMutation({ mutationFn: api.createAnnouncement, onSuccess: refresh });
  const remove = useMutation({ mutationFn: api.deleteAnnouncement, onSuccess: refresh });
  if (list.isLoading || classes.isLoading) return <Loading label="Loading announcements…" />;
  if (list.isError) return <ErrorState error={list.error} retry={() => list.refetch()} />;
  const classId = cls || (classes.data?.find((c) => !c.archived)?.id ?? "");
  return (
    <div>
      <form onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); create.mutate({ classId, title: String(f.get("title")), body: String(f.get("body")), pinned: f.get("pinned") === "on" }, { onSuccess: () => form.reset() }); }}>
        <label>Class<ClassSelect classes={classes.data ?? []} value={classId} onChange={setCls} /></label>
        <label>Title<input name="title" required /></label>
        <label>Message<textarea name="body" rows={3} required /></label>
        <label className="checkbox-label"><input type="checkbox" name="pinned" /> Pin to the top</label>
        {create.isError && <p role="alert" className="form-error">{create.error.message}</p>}
        <button className="ink-button" disabled={create.isPending}>{create.isPending ? "Posting…" : "Post announcement"}</button>
      </form>
      <h2 className="section-title">Posted</h2>
      {!list.data?.length && <Empty title="No announcements yet" />}
      {[...(list.data ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned)).map((a) => (
        <article className="paper-card row" key={a.id}>
          <div><span className="micro">{a.pinned && <Pin size={12} />} {classes.data?.find((c) => c.id === a.classId)?.name} · {whenTime(a.createdAt)}</span><h2>{a.title}</h2><p>{a.body}</p></div>
          <button className="ghost" aria-label={`Delete ${a.title}`} disabled={remove.isPending} onClick={() => remove.mutate(a.id)}><Trash2 size={14} /></button>
        </article>
      ))}
    </div>
  );
}

export function LecturerSettingsPanel() {
  const q = useQuery({ queryKey: ["lec-settings"], queryFn: api.getLecturerSettings });
  const client = useQueryClient();
  const [draft, setDraft] = useState<LecturerSettings | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useMutation({ mutationFn: api.saveLecturerSettings, onSuccess: async () => { setSaved(true); await client.invalidateQueries({ queryKey: ["lec-settings"] }); } });
  if (q.isLoading) return <Loading label="Loading settings…" />;
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const s = draft ?? q.data;
  if (!s) return null;
  const set = (p: Partial<LecturerSettings>) => { setSaved(false); setDraft({ ...s, ...p }); };
  const exportData = async () => {
    const [classes, assignments, subs] = await Promise.all([api.getClasses(), api.getLecturerAssignments(), api.getSubmissions()]);
    const url = URL.createObjectURL(new Blob([JSON.stringify({ classes, assignments, submissions: subs }, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "onus-lecturer-export.json"; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(s); }}>
      <label>Display name<input value={s.displayName} onChange={(e) => set({ displayName: e.target.value })} required /></label>
      <label>Title<input value={s.title} onChange={(e) => set({ title: e.target.value })} /></label>
      <fieldset><legend>Notifications</legend>
        <label className="checkbox-label"><input type="checkbox" checked={s.notifyFlags} onChange={(e) => set({ notifyFlags: e.target.checked })} /> Flagged answers</label>
        <label className="checkbox-label"><input type="checkbox" checked={s.notifySubmissions} onChange={(e) => set({ notifySubmissions: e.target.checked })} /> New submissions to mark</label>
        <label className="checkbox-label"><input type="checkbox" checked={s.notifyWeeklyDigest} onChange={(e) => set({ notifyWeeklyDigest: e.target.checked })} /> Weekly class digest</label>
      </fieldset>
      <fieldset><legend>Privacy</legend>
        <label className="checkbox-label"><input type="checkbox" checked={s.defaultShareStudentData} onChange={(e) => set({ defaultShareStudentData: e.target.checked })} /> Ask new students to share their name and progress with me</label>
        <p className="micro">Students decide for themselves. Without their consent you only see class-level figures.</p>
      </fieldset>
      {save.isError && <p role="alert" className="form-error">{save.error.message}</p>}
      {saved && <p role="status" className="micro">Settings saved.</p>}
      <div className="admin-filters"><button className="ink-button" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save settings"}</button><button type="button" className="ghost" onClick={exportData}>Export my class data</button></div>
    </form>
  );
}
