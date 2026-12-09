import { useState } from "react";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { api } from "@/services/api";
import { briefQuery } from "@/lib/onus";
import type { BriefReviewStatus } from "@/types/api";
import { ErrorState, Loading } from "../common";
import { ReviewedBadge } from "../tutor/source-card";
import { FlagQueue } from "../admin/flag-queue";
import { ClassSelect, Empty, useClasses, whenTime } from "./shared";

const LABEL: Record<BriefReviewStatus, string> = { pending: "Not reviewed", approved: "Approved", changes_requested: "Changes requested", rejected: "Rejected" };

export function ContentReview() {
  const { data: briefs } = useSuspenseQuery(briefQuery);
  const reviews = useQuery({ queryKey: ["lec-reviews"], queryFn: api.getBriefReviews });
  const materials = useQuery({ queryKey: ["lec-materials"], queryFn: api.getMaterials });
  const classes = useClasses();
  const client = useQueryClient();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [title, setTitle] = useState("");
  const [cls, setCls] = useState("");
  const done = async () => { await client.invalidateQueries({ queryKey: ["lec-reviews"] }); await client.invalidateQueries({ queryKey: ["briefs"] }); await client.invalidateQueries({ queryKey: ["saved"] }); };
  const review = useMutation({ mutationFn: (v: { id: string; status: "approved" | "changes_requested" | "rejected" }) => api.reviewBrief(v.id, { status: v.status, note: notes[v.id] ?? "" }), onSuccess: done });
  const add = useMutation({ mutationFn: () => api.addMaterial(cls || (classes.data?.[0]?.id ?? ""), title), onSuccess: async () => { setTitle(""); await client.invalidateQueries({ queryKey: ["lec-materials"] }); } });
  const send = useMutation({ mutationFn: api.sendMaterialToAdmin, onSuccess: () => client.invalidateQueries({ queryKey: ["lec-materials"] }) });
  if (reviews.isLoading) return <Loading label="Loading reviews…" />;
  if (reviews.isError) return <ErrorState error={reviews.error} retry={() => reviews.refetch()} />;
  return (
    <div>
      <h2 className="section-title">Case briefs</h2>
      {briefs.map((b) => {
        const r = reviews.data?.find((x) => x.briefId === b.id);
        return (
          <article className="paper-card" key={b.id}>
            <h2>{b.caseName}</h2><p className="mono muted">{b.citation}</p>
            <p><span className="neutral-badge">{LABEL[r?.status ?? "pending"]}</span> <ReviewedBadge by={b.reviewedBy} /></p>
            <label>Note to the editor (required unless approving)<input value={notes[b.id] ?? ""} onChange={(e) => setNotes({ ...notes, [b.id]: e.target.value })} /></label>
            <div className="admin-filters">
              <button className="ink-button" disabled={review.isPending} onClick={() => review.mutate({ id: b.id, status: "approved" })}>Approve</button>
              <button className="ghost" disabled={review.isPending} onClick={() => review.mutate({ id: b.id, status: "changes_requested" })}>Request changes</button>
              <button className="ghost" disabled={review.isPending} onClick={() => review.mutate({ id: b.id, status: "rejected" })}>Reject</button>
            </div>
            {!!r?.history.length && <ul className="history-list">{r.history.map((h) => <li key={h.at}><span className="micro">{whenTime(h.at)} · {h.by} · {LABEL[h.status]}</span>{h.note}</li>)}</ul>}
          </article>
        );
      })}
      {review.isError && <p role="alert" className="form-error">{review.error.message}</p>}
      <h2 className="section-title">Your materials</h2>
      <p className="micro">Uploads stay private to your class. Sending to admin only requests review; nothing enters the corpus until an admin approves it.</p>
      <form className="admin-filters" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <ClassSelect classes={classes.data ?? []} value={cls || (classes.data?.[0]?.id ?? "")} onChange={setCls} />
        <input aria-label="Material title" placeholder="Week 7 notes.pdf" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="ghost" disabled={add.isPending}><Upload size={14} /> Add</button>
      </form>
      {add.isError && <p role="alert" className="form-error">{add.error.message}</p>}
      {!materials.data?.length && <Empty title="No materials yet" />}
      {materials.data?.map((m) => <article className="paper-card row" key={m.id}><div><strong>{m.title}</strong><p className="micro">{whenTime(m.uploadedAt)}</p></div>{m.status === "sent_to_admin" ? <span className="neutral-badge">Sent to admin</span> : <button className="ghost" disabled={send.isPending} onClick={() => send.mutate(m.id)}>Send to admin for review</button>}</article>)}
    </div>
  );
}

export function FlaggedAnswers() {
  return (
    <div>
      <p className="micro">Review answers students flagged. To forward one to an administrator, assign it to them in the review panel.</p>
      <FlagQueue />
    </div>
  );
}
