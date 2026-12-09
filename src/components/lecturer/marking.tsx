import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { api } from "@/services/api";
import type { MarkingSubmission } from "@/types/api";
import { ErrorState, Loading } from "../common";
import { ClassSelect, Empty, useClasses, whenTime } from "./shared";

export function Marking() {
  const subs = useQuery({ queryKey: ["lec-subs"], queryFn: api.getSubmissions });
  const classes = useClasses();
  const [cls, setCls] = useState("all");
  const [kind, setKind] = useState("all");
  const [status, setStatus] = useState("pending");
  const [csvError, setCsvError] = useState("");
  if (subs.isLoading || classes.isLoading) return <Loading label="Loading the marking queue…" />;
  if (subs.isError) return <ErrorState error={subs.error} retry={() => subs.refetch()} />;
  const shown = (subs.data ?? []).filter((s) => (cls === "all" || s.classId === cls) && (kind === "all" || s.kind === kind) && (status === "all" || (status === "pending") === (s.lecturerMark === undefined)));
  const exportCsv = async () => {
    try {
      const csv = await api.exportMarksCsv(cls);
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url; a.download = "onus-marks.csv"; a.click();
      URL.revokeObjectURL(url);
      setCsvError("");
    } catch (e) { setCsvError(e instanceof Error ? e.message : "Export failed."); }
  };
  return (
    <div>
      <div className="admin-filters" role="search">
        <ClassSelect classes={classes.data ?? []} value={cls} onChange={setCls} all label="Class" />
        <select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value)}><option value="all">IRAC and moot</option><option value="irac">IRAC answers</option><option value="moot">Moot scorecards</option></select>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="pending">Awaiting mark</option><option value="marked">Marked</option><option value="all">All</option></select>
        <button className="ghost" onClick={exportCsv}><Download size={15} /> Export CSV</button>
      </div>
      {csvError && <p role="alert" className="form-error">{csvError}</p>}
      <p className="micro">The AI mark is an illustrative estimate to speed you up. Your mark is the one students see and the only one exported as final.</p>
      {!shown.length && <Empty title="Nothing to mark here">Submissions from IRAC practice and moots will queue up here.</Empty>}
      {shown.map((s) => <SubmissionCard key={s.id} s={s} />)}
    </div>
  );
}

function SubmissionCard({ s }: { s: MarkingSubmission }) {
  const client = useQueryClient();
  const [mark, setMark] = useState(String(s.lecturerMark ?? s.aiMark));
  const [comment, setComment] = useState(s.lecturerComment ?? "");
  const save = useMutation({ mutationFn: () => api.markSubmission(s.id, { mark: Number(mark), comment }), onSuccess: () => client.invalidateQueries({ queryKey: ["lec-subs"] }) });
  return (
    <article className="paper-card">
      <span className="micro">{s.kind === "moot" ? "MOOT SCORECARD" : "IRAC ANSWER"} · {s.studentLabel.toUpperCase()} · {whenTime(s.submittedAt).toUpperCase()}</span>
      <h2>{s.prompt}</h2>
      <p className="flag-snippet">{s.answer}</p>
      <p><span className="neutral-badge">AI estimate {s.aiMark}/{s.maxMark}</span> <span className="muted">{s.aiComment}</span></p>
      <div className="form-row">
        <label>Your mark (out of {s.maxMark})<input type="number" min={0} max={s.maxMark} value={mark} onChange={(e) => setMark(e.target.value)} /></label>
        <label>Comment<input value={comment} onChange={(e) => setComment(e.target.value)} /></label>
      </div>
      {save.isError && <p role="alert" className="form-error">{save.error.message}</p>}
      <button className="ink-button" disabled={save.isPending || mark === ""} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : s.lecturerMark === undefined ? "Save final mark" : "Update mark"}</button>
      {s.lecturerMark !== undefined && <span className="micro"> Marked {s.lecturerMark}/{s.maxMark}{s.markedAt ? ` on ${whenTime(s.markedAt)}` : ""}</span>}
    </article>
  );
}
