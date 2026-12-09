import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { api } from "@/services/api";
import type { FlagClassification, FlaggedItem } from "@/types/api";
import { ErrorState, Loading, Modal } from "../common";

const CLASS_LABEL: Record<FlagClassification, string> = { corpus_error: "Corpus error", ai_error: "AI error", student_error: "Student mistake", other: "Other" };

/** Student-flagged answers: assign, classify, resolve, and optionally turn the fix into an eval test. */
export function FlagQueue({ allowEval = false }: { allowEval?: boolean }) {
  const flags = useQuery({ queryKey: ["flags"], queryFn: api.getFlags });
  const users = useQuery({ queryKey: ["users"], queryFn: api.getUsers });
  const client = useQueryClient();
  const [review, setReview] = useState<FlaggedItem | null>(null);
  const [note, setNote] = useState("");
  const [cls, setCls] = useState<FlagClassification>("corpus_error");
  const [toEval, setToEval] = useState(true);
  const [fStatus, setFStatus] = useState("open");
  const [fClass, setFClass] = useState("all");
  const reviewers = (users.data ?? []).filter((u) => u.role !== "student" && u.status === "active");
  const done = async () => { setReview(null); setNote(""); await client.invalidateQueries({ queryKey: ["flags"] }); await client.invalidateQueries({ queryKey: ["eval"] }); await client.invalidateQueries({ queryKey: ["audit"] }); };
  const update = useMutation({
    mutationFn: (v: { id: string; status: "open" | "resolved"; note: string; evalIt?: boolean; classification?: FlagClassification; assigneeId?: string }) =>
      api.reviewFlag(v.id, { status: v.status, reviewerNote: v.note, ...(v.evalIt ? { addToEval: true } : {}), ...(v.classification ? { classification: v.classification } : {}), ...(v.assigneeId !== undefined ? { assigneeId: v.assigneeId } : {}) }),
    onSuccess: done,
  });
  const shown = useMemo(() => (flags.data ?? []).filter((f) => (fStatus === "all" || f.status === fStatus) && (fClass === "all" || f.classification === fClass)), [flags.data, fStatus, fClass]);
  if (flags.isLoading) return <Loading label="Loading flagged answers…" />;
  if (flags.isError) return <ErrorState error={flags.error} retry={() => flags.refetch()} />;
  const all = flags.data ?? [];
  if (!all.length)
    return (
      <div className="empty-state"><ShieldCheck size={30} /><h2>A clear review queue.</h2><p>Answers flagged by students will appear here for a closer look.</p><Link to="/app" search={{ q: "" }} className="ghost">Explore the Tutor</Link></div>
    );
  const open = all.filter((f) => f.status === "open").length;
  return (
    <div className="flag-list">
      <div className="kpi-strip">
        <div className="kpi"><span className="micro">OPEN</span><strong>{open}</strong></div>
        <div className="kpi"><span className="micro">UNASSIGNED</span><strong>{all.filter((f) => f.status === "open" && !f.assigneeId).length}</strong></div>
        <div className="kpi"><span className="micro">RESOLVED</span><strong>{all.length - open}</strong></div>
      </div>
      <div className="admin-filters">
        <select aria-label="Status" value={fStatus} onChange={(e) => setFStatus(e.target.value)}><option value="open">Open</option><option value="resolved">Resolved</option><option value="all">All</option></select>
        <select aria-label="Classification" value={fClass} onChange={(e) => setFClass(e.target.value)}><option value="all">Any classification</option>{(Object.keys(CLASS_LABEL) as FlagClassification[]).map((c) => <option key={c} value={c}>{CLASS_LABEL[c]}</option>)}</select>
      </div>
      {!shown.length && <p className="muted">Nothing matches these filters.</p>}
      {shown.map((f) => (
        <article className="flag-card" key={f.id}>
          <div className="flag-heading">
            <span className="neutral-badge">{f.status === "resolved" ? "Resolved" : "Open review"}</span>
            {f.classification && <span className="neutral-badge">{CLASS_LABEL[f.classification]}</span>}
            {f.addedToEval && <span className="neutral-badge">Added to eval</span>}
            <span className="micro">{f.createdAt.slice(0, 10)}</span>
          </div>
          <h2>{f.question}</h2>
          <p className="flag-snippet">{f.answerPreview}</p>
          <p><span className="muted">Reason:</span> {f.reason.replaceAll("_", " ")}</p>
          <p><span className="muted">Student notes:</span> {f.studentNotes || "No additional notes."}</p>
          {f.reviewerNote && <p className="review-note">Reviewer: {f.reviewerNote}</p>}
          <div className="answer-actions">
            <label className="inline-label">Assigned to
              <select aria-label={`Assign ${f.question}`} value={f.assigneeId ?? ""} disabled={update.isPending || f.status === "resolved"} onChange={(e) => update.mutate({ id: f.id, status: f.status, note: f.reviewerNote ?? "", assigneeId: e.target.value })}>
                <option value="">Unassigned</option>{reviewers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </label>
            {f.status === "open"
              ? <button className="ink-button" onClick={() => { setReview(f); setNote(f.reviewerNote ?? ""); setCls(f.classification ?? "corpus_error"); }}>Resolve…</button>
              : <button className="ghost" disabled={update.isPending} onClick={() => update.mutate({ id: f.id, status: "open", note: f.reviewerNote ?? "Reopened for review." })}>Reopen</button>}
          </div>
        </article>
      ))}
      {update.isError && <p role="alert" className="form-error">{update.error.message}</p>}
      {review && (
        <Modal title="Resolve flagged answer" onClose={() => setReview(null)}>
          <form onSubmit={(e) => { e.preventDefault(); update.mutate({ id: review.id, status: "resolved", note, classification: cls, evalIt: allowEval && toEval }); }}>
            <p>{review.question}</p>
            <label>What was wrong?
              <select value={cls} onChange={(e) => setCls(e.target.value as FlagClassification)}>{(Object.keys(CLASS_LABEL) as FlagClassification[]).map((c) => <option key={c} value={c}>{CLASS_LABEL[c]}</option>)}</select>
            </label>
            <label>Correction / reviewer note<textarea required rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you check or fix?" /></label>
            {allowEval && <label className="checkbox-label"><input type="checkbox" checked={toEval} onChange={(e) => setToEval(e.target.checked)} /> Turn this fix into a new eval test case</label>}
            <button className="ink-button" disabled={update.isPending}>{update.isPending ? "Saving…" : "Resolve"}</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
