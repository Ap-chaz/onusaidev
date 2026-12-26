import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, History, Pencil, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { CorpusDocument, TreatmentStatus, UpdateDocumentRequest } from "@/types/api";
import { TreatmentPill } from "../tutor/source-card";
import { ErrorState, External, Loading, Modal } from "../common";

const UNITS = [["torts", "Law of Torts"], ["contract", "Law of Contract"], ["social-foundations", "Social Foundations of Law"], ["constitutional", "Constitutional Law"], ["legal-systems", "Legal Systems and Methods"], ["criminal", "Criminal Law"]] as const;
const STATUS_LABEL = { indexed: "Indexed", pending_review: "Pending review", retired: "Retired" } as const;
const day = (iso: string) => iso.slice(0, 10);

export function CorpusPanel() {
  const client = useQueryClient();
  const docs = useQuery({ queryKey: ["documents"], queryFn: api.getDocuments });
  const [q, setQ] = useState("");
  const [deleting, setDeleting] = useState<CorpusDocument | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteDocument(id),
    onSuccess: () => {
      setDeleting(null);
      client.invalidateQueries({ queryKey: ["documents"] });
    },
  });
  const [type, setType] = useState("all");
  const [unit, setUnit] = useState("all");
  const [status, setStatus] = useState("all");
  const [edit, setEdit] = useState<CorpusDocument | null>(null);
  const [hist, setHist] = useState<string | null>(null);
  const list = useMemo(
    () => (docs.data ?? []).filter((d) =>
      (type === "all" || d.type === type) && (unit === "all" || d.unitId === unit) && (status === "all" || d.status === status) &&
      (!q.trim() || `${d.title} ${d.citation} ${d.courtOrBody}`.toLowerCase().includes(q.trim().toLowerCase()))),
    [docs.data, q, type, unit, status],
  );
  if (docs.isLoading) return <Loading label="Loading corpus metadata…" />;
  if (docs.isError) return <ErrorState error={docs.error} retry={() => docs.refetch()} />;
  const all = docs.data ?? [];
  const count = (s: CorpusDocument["status"]) => all.filter((d) => d.status === s).length;
  return (
    <>
      <div className="kpi-strip">
        <div className="kpi"><span className="micro">DOCUMENTS</span><strong>{all.length}</strong></div>
        <div className="kpi"><span className="micro">INDEXED</span><strong>{count("indexed")}</strong></div>
        <div className="kpi"><span className="micro">PENDING REVIEW</span><strong>{count("pending_review")}</strong></div>
        <div className="kpi"><span className="micro">RETIRED</span><strong>{count("retired")}</strong></div>
      </div>
      <div className="admin-filters" role="search">
        <input aria-label="Search the corpus" placeholder="Search title, citation or court" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}><option value="all">All types</option><option value="case">Cases</option><option value="statute">Statutes</option><option value="constitution">Constitution</option><option value="theory">Theory / Doctrine</option></select>
        <select aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)}><option value="all">All units</option>{UNITS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">All statuses</option><option value="indexed">Indexed</option><option value="pending_review">Pending review</option><option value="retired">Retired</option></select>
      </div>
      <p className="micro">Showing {list.length} of {all.length}. Confirm licensing before live use. A retired document stops being cited by the tutor.</p>
      <div className="document-list">
        {list.map((doc) => (
          <article className={`document-card${doc.status === "retired" ? " retired" : ""}`} key={doc.id}>
            <div className="document-icon"><FileText size={22} /></div>
            <div className="document-details">
              <div className="document-heading">
                <h2>{doc.title}</h2>
                <span className="neutral-badge">{STATUS_LABEL[doc.status]}</span>
                {doc.type === "case" && <TreatmentPill status={doc.treatment} />}
              </div>
              <p className="mono">{doc.citation} · {doc.courtOrBody} · {doc.year}</p>
              <div className="document-metadata">
                <span>{doc.type === "case" ? "Case" : doc.type === "statute" ? "Statute" : doc.type === "theory" ? "Theory / Doctrine" : "Constitution"}</span>
                <span>{UNITS.find(([id]) => id === doc.unitId)?.[1] ?? doc.unitId}</span>
                <span>{doc.chunkCount} indexed passages</span>
              </div>
              <p className="micro">Licence note: {doc.licenceNote}</p>
              <div className="document-bottom">
                <span className="micro">Last checked: {doc.lastCheckedAt}</span>
                <External href={doc.sourceUrl}>Source</External>
                <button className="ghost" onClick={() => setEdit(doc)}><Pencil size={14} /> Edit</button>
                <button className="ghost" onClick={() => setDeleting(doc)}><Trash2 size={14} /> Delete</button>
                <button className="ghost" aria-expanded={hist === doc.id} onClick={() => setHist(hist === doc.id ? null : doc.id)}><History size={14} /> History ({doc.history?.length ?? 0})</button>
              </div>
              {hist === doc.id && (
                <ol className="history-list">
                  {(doc.history ?? []).map((h, i) => <li key={i}><span className="micro">{day(h.at)} · {h.actor}</span> {h.change}</li>)}
                  {!doc.history?.length && <li className="muted">No recorded changes.</li>}
                </ol>
              )}
            </div>
          </article>
        ))}
      </div>
      {!list.length && <div className="empty-state"><h2>No documents match</h2><p>Clear a filter, or ingest a new document.</p></div>}
      {edit && <EditDocument doc={edit} onClose={() => setEdit(null)} />}
      {deleting && (
        <Modal title="Delete this document?" onClose={() => setDeleting(null)}>
          <p>Delete {deleting.title} from the corpus and from the tutor's live sources? This cannot be undone.</p>
          {remove.isError && <p role="alert" className="form-error">{remove.error.message}</p>}
          <div className="answer-actions">
            <button className="ghost" type="button" onClick={() => setDeleting(null)}>Cancel</button>
            <button className="ink-button" type="button" disabled={remove.isPending} onClick={() => remove.mutate(deleting.id)}>
              {remove.isPending ? "Deleting…" : "Delete document"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

function EditDocument({ doc, onClose }: { doc: CorpusDocument; onClose: () => void }) {
  const client = useQueryClient();
  const [confirmRetire, setConfirmRetire] = useState(false);
  const save = useMutation({
    mutationFn: (p: UpdateDocumentRequest) => api.updateDocument(doc.id, p),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ["documents"] }); await client.invalidateQueries({ queryKey: ["audit"] }); onClose(); },
  });
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const tr = String(f.get("treatment"));
    const p: UpdateDocumentRequest = {
      title: String(f.get("title")), citation: String(f.get("citation")), courtOrBody: String(f.get("body")), year: Number(f.get("year")),
      unitId: String(f.get("unit")), sourceUrl: String(f.get("url")), licenceNote: String(f.get("licence")),
      status: String(f.get("status")) as CorpusDocument["status"], markChecked: f.get("checked") === "on", note: String(f.get("note")),
    };
    if (doc.type === "case") p.treatment = tr ? (tr as TreatmentStatus) : undefined;
    save.mutate(p);
  }
  return (
    <Modal title="Edit document" onClose={onClose}>
      <form onSubmit={submit}>
        <label>Title<input name="title" required defaultValue={doc.title} /></label>
        <div className="form-row">
          <label>Citation<input name="citation" required defaultValue={doc.citation} /></label>
          <label>Year<input name="year" type="number" min="1800" max="2100" required defaultValue={doc.year} /></label>
        </div>
        <div className="form-row">
          <label>Court / body<input name="body" required defaultValue={doc.courtOrBody} /></label>
          <label>Unit<select name="unit" defaultValue={doc.unitId}>{UNITS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></label>
        </div>
        {doc.type === "case" && (
          <label>Later treatment
            <select name="treatment" defaultValue={doc.treatment ?? ""}>
              <option value="">Not assessed</option><option value="good_law">Good law</option><option value="followed">Followed</option><option value="distinguished">Distinguished / narrowed</option><option value="overruled">Overruled</option>
            </select>
          </label>
        )}
        <label>Status
          <select name="status" defaultValue={doc.status} onChange={(e) => setConfirmRetire(e.target.value === "retired" && doc.status !== "retired")}>
            <option value="indexed">Indexed</option><option value="pending_review">Pending review</option><option value="retired">Retired</option>
          </select>
        </label>
        {confirmRetire && <p className="admin-notice">Retiring removes this source from the tutor's answers. Students will no longer see it cited.</p>}
        <label>Official source URL<input name="url" type="url" required defaultValue={doc.sourceUrl} /></label>
        <label>Licence note<input name="licence" required defaultValue={doc.licenceNote} /></label>
        <label className="checkbox-label"><input type="checkbox" name="checked" /> Mark as re-checked against the official source today</label>
        <label>Change note (kept in the history)<input name="note" placeholder="Why this change?" /></label>
        {save.isError && <p role="alert" className="form-error">{save.error.message}</p>}
        <button className="ink-button" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save changes"}</button>
      </form>
    </Modal>
  );
}
