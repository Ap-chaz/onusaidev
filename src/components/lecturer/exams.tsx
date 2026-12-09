import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Send, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { ExamCustomQuestion, LecturerExam } from "@/types/api";
import { ErrorState, Loading, Modal } from "../common";
import { ClassSelect, Empty, useClasses, whenTime } from "./shared";

function Distribution({ exam }: { exam: LecturerExam }) {
  if (!exam.scores.length) return <p className="muted">No submissions yet.</p>;
  const bins = [0, 0, 0, 0, 0];
  exam.scores.forEach((s) => { bins[Math.min(4, Math.floor((s / exam.totalMarks) * 5))]! += 1; });
  const max = Math.max(...bins);
  const avg = Math.round((exam.scores.reduce((a, b) => a + b, 0) / exam.scores.length) * 10) / 10;
  return (
    <>
      <p className="micro">{exam.scores.length} submissions · average {avg}/{exam.totalMarks} · highest {Math.max(...exam.scores)} · lowest {Math.min(...exam.scores)}</p>
      <div className="trend" role="img" aria-label={`Score distribution: ${bins.map((b, i) => `${i * 20}-${i * 20 + 20}% band ${b} students`).join(", ")}`}>
        {bins.map((b, i) => <div className="trend-col" key={i}><span style={{ height: `${(b / max) * 100}%` }} /><small>{i * 20}–{i * 20 + 20}%</small></div>)}
      </div>
    </>
  );
}

export function Exams() {
  const list = useQuery({ queryKey: ["lec-exams"], queryFn: api.getExams });
  const classes = useClasses();
  const client = useQueryClient();
  const [edit, setEdit] = useState<boolean>(false);
  const [preview, setPreview] = useState<LecturerExam | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: ["lec-exams"] });
  const release = useMutation({ mutationFn: api.releaseExam, onSuccess: async () => { setPreview(null); await refresh(); } });
  const remove = useMutation({ mutationFn: api.deleteExam, onSuccess: refresh });
  const papers = useQuery({ queryKey: ["papers"], queryFn: api.getPastPapers });
  if (list.isLoading || classes.isLoading) return <Loading label="Loading exams…" />;
  if (list.isError) return <ErrorState error={list.error} retry={() => list.refetch()} />;
  const cls = classes.data ?? [];
  const items = list.data ?? [];
  return (
    <div>
      <div className="flash-head"><span className="micro">{items.length} EXAMS</span><button className="ghost" onClick={() => setEdit(true)}><Plus size={15} /> Build an exam</button></div>
      {!items.length && <Empty title="No exams yet">Combine past-paper questions and your own into a timed paper.</Empty>}
      {items.map((e) => (
        <article className="paper-card" key={e.id}>
          <span className="micro">{cls.find((c) => c.id === e.classId)?.name.toUpperCase()} · {e.status.toUpperCase()}{e.releasedAt ? ` · RELEASED ${whenTime(e.releasedAt).toUpperCase()}` : ""}</span>
          <h2>{e.title}</h2>
          <p className="muted">{e.durationMins} minutes · {e.totalMarks} marks · {e.paperIds.length} past questions · {e.custom.length} custom</p>
          {e.status !== "draft" && <Distribution exam={e} />}
          <div className="admin-filters">
            {e.status === "draft" && <button className="ink-button" onClick={() => setPreview(e)}><Send size={14} /> Preview and release</button>}
            <button className="ghost" onClick={() => remove.mutate(e.id)} disabled={remove.isPending}><Trash2 size={14} /> Delete</button>
          </div>
        </article>
      ))}
      {remove.isError && <p role="alert" className="form-error">{remove.error.message}</p>}
      {edit && <ExamForm classes={cls} papers={papers.data ?? []} onClose={() => setEdit(false)} onSaved={async () => { setEdit(false); await refresh(); }} />}
      {preview && (
        <Modal title={`Preview: ${preview.title}`} onClose={() => setPreview(null)}>
          <p className="micro">{preview.durationMins} minutes · {preview.totalMarks} marks. This is what students will see.</p>
          <ol>{preview.paperIds.map((id) => { const p = papers.data?.find((x) => x.id === id); return <li key={id}>{p?.question ?? id} <span className="micro">({p?.marks} marks)</span></li>; })}{preview.custom.map((c) => <li key={c.id}>{c.text} <span className="micro">({c.marks} marks)</span></li>)}</ol>
          {release.isError && <p role="alert" className="form-error">{release.error.message}</p>}
          <button className="ink-button" disabled={release.isPending} onClick={() => release.mutate(preview.id)}>{release.isPending ? "Releasing…" : "Release to class"}</button>
        </Modal>
      )}
    </div>
  );
}

function ExamForm({ classes, papers, onClose, onSaved }: { classes: import("@/types/api").LecturerClass[]; papers: import("@/types/api").PastPaperQuestion[]; onClose: () => void; onSaved: () => void }) {
  const [classId, setClassId] = useState(classes.find((c) => !c.archived)?.id ?? "");
  const [picked, setPicked] = useState<string[]>([]);
  const [custom, setCustom] = useState<ExamCustomQuestion[]>([]);
  const save = useMutation({ mutationFn: api.saveExam, onSuccess: onSaved });
  const unit = classes.find((c) => c.id === classId)?.unitId;
  const total = picked.reduce((n, id) => n + (papers.find((p) => p.id === id)?.marks ?? 0), 0) + custom.reduce((n, c) => n + (c.marks || 0), 0);
  return (
    <Modal title="Build an exam" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); save.mutate({ classId, title: String(f.get("title")), durationMins: Number(f.get("mins")), paperIds: picked, custom }); }}>
        <label>Class<ClassSelect classes={classes} value={classId} onChange={(v) => { setClassId(v); setPicked([]); }} /></label>
        <label>Title<input name="title" required placeholder="Mid-semester CAT" /></label>
        <label>Duration (minutes)<input name="mins" type="number" min={10} max={300} required defaultValue={90} /></label>
        <fieldset><legend>Past-paper questions</legend>
          {papers.filter((p) => p.unitId === unit).map((p) => <label key={p.id} className="checkbox-label"><input type="checkbox" checked={picked.includes(p.id)} onChange={() => setPicked(picked.includes(p.id) ? picked.filter((x) => x !== p.id) : [...picked, p.id])} /> {p.title} ({p.marks} marks, {p.institution} {p.year})</label>)}
          {!papers.some((p) => p.unitId === unit) && <p className="muted">No past papers for this unit; add custom questions below.</p>}
        </fieldset>
        <fieldset><legend>Custom questions</legend>
          {custom.map((c, i) => (
            <div className="form-row" key={c.id}>
              <label>Question {i + 1}<textarea rows={2} value={c.text} onChange={(e) => setCustom(custom.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)))} /></label>
              <label>Marks<input type="number" min={1} value={c.marks} onChange={(e) => setCustom(custom.map((x) => (x.id === c.id ? { ...x, marks: Number(e.target.value) } : x)))} /></label>
            </div>
          ))}
          <button type="button" className="ghost" onClick={() => setCustom([...custom, { id: crypto.randomUUID(), text: "", marks: 10 }])}><Plus size={14} /> Add question</button>
        </fieldset>
        <p className="micro">Total: {total} marks</p>
        {save.isError && <p role="alert" className="form-error">{save.error.message}</p>}
        <button className="ink-button" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save draft"}</button>
      </form>
    </Modal>
  );
}
