import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { api } from "@/services/api";
import type { FlaggedItem } from "@/types/api";
import { ErrorState, Loading, Modal } from "../common";

/** Student-flagged answers. Resolving can turn the fix into a new eval test case. */
export function FlagQueue({ allowEval = false }: { allowEval?: boolean }) {
  const flags = useQuery({ queryKey: ["flags"], queryFn: api.getFlags });
  const client = useQueryClient();
  const [review, setReview] = useState<FlaggedItem | null>(null);
  const [note, setNote] = useState("");
  const [toEval, setToEval] = useState(true);
  const update = useMutation({
    mutationFn: (v: { id: string; status: "open" | "resolved"; note: string; evalIt?: boolean }) =>
      api.reviewFlag(v.id, { status: v.status, reviewerNote: v.note, ...(v.evalIt ? { addToEval: true } : {}) }),
    onSuccess: async () => { setReview(null); setNote(""); await client.invalidateQueries({ queryKey: ["flags"] }); await client.invalidateQueries({ queryKey: ["eval"] }); },
  });
  if (flags.isLoading) return <Loading label="Loading flagged answers…" />;
  if (flags.isError) return <ErrorState error={flags.error} retry={() => flags.refetch()} />;
  if (!flags.data?.length)
    return (
      <div className="empty-state"><ShieldCheck size={30} /><h2>A clear review queue.</h2><p>Answers flagged by students will appear here for a closer look.</p><Link to="/app" search={{ q: "" }} className="ghost">Explore the Tutor</Link></div>
    );
  return (
    <div className="flag-list">
      {flags.data.map((f) => (
        <article className="flag-card" key={f.id}>
          <div className="flag-heading"><span className="neutral-badge">{f.status === "resolved" ? "Resolved" : "Open review"}</span>{f.addedToEval && <span className="neutral-badge">Added to eval</span>}<span className="micro">{f.createdAt.slice(0, 10)}</span></div>
          <h2>{f.question}</h2>
          <p className="flag-snippet">{f.answerPreview}</p>
          <p><span className="muted">Reason:</span> {f.reason.replaceAll("_", " ")}</p>
          <p><span className="muted">Student notes:</span> {f.studentNotes || "No additional notes."}</p>
          {f.reviewerNote && <p className="review-note">Reviewer: {f.reviewerNote}</p>}
          <div className="answer-actions">
            <button className="ghost" disabled={update.isPending} onClick={() => update.mutate({ id: f.id, status: "resolved", note: "Marked verified by demo reviewer." })}>Mark Verified</button>
            <button className="ghost" disabled={update.isPending} onClick={() => update.mutate({ id: f.id, status: "open", note: "Needs legal review." })}>Needs Legal Review</button>
            <button className="ghost" onClick={() => { setReview(f); setNote(f.reviewerNote ?? ""); }}>Resolve with Correction Note</button>
          </div>
        </article>
      ))}
      {update.isError && <p role="alert" className="form-error">{update.error.message}</p>}
      {review && (
        <Modal title="Resolve with a correction note" onClose={() => setReview(null)}>
          <form onSubmit={(e) => { e.preventDefault(); update.mutate({ id: review.id, status: "resolved", note, evalIt: allowEval && toEval }); }}>
            <p>{review.question}</p>
            <label>Correction / reviewer note<textarea required rows={5} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            {allowEval && <label className="checkbox-label"><input type="checkbox" checked={toEval} onChange={(e) => setToEval(e.target.checked)} /> Turn this fix into a new eval test case</label>}
            <button className="ink-button" disabled={update.isPending}>{update.isPending ? "Saving…" : "Resolve answer"}</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
