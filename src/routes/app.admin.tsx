import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, FileText, Flag, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/auth";
import { Modal, Loading, ErrorState, External } from "@/components/common";
import { api } from "@/services/api";
import { pageHead } from "@/lib/onus";
import type { DocumentMetadataRequest, FlaggedItem, ReviewFlagRequest } from "@/types/api";
export const Route = createFileRoute("/app/admin")({
  validateSearch: (s: Record<string, unknown>) => ({
    tab: typeof s["tab"] === "string" ? s["tab"] : "documents",
  }),
  head: () => pageHead("Admin Review"),
  component: Admin,
});
function Admin() {
  const { user } = useAuth();
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [add, setAdd] = useState(false);
  const [review, setReview] = useState<FlaggedItem | null>(null);
  const [note, setNote] = useState("");
  const client = useQueryClient();
  const documents = useQuery({
    queryKey: ["documents"],
    queryFn: api.getDocuments,
    enabled: user?.role === "admin",
  });
  const flags = useQuery({
    queryKey: ["flags"],
    queryFn: api.getFlags,
    enabled: user?.role === "admin",
  });
  const create = useMutation({
    mutationFn: api.addDocument,
    onSuccess: async () => {
      setAdd(false);
      await client.invalidateQueries({ queryKey: ["documents"] });
    },
  });
  const update = useMutation({
    mutationFn: ({ id, data }: { id: string; data: ReviewFlagRequest }) => api.reviewFlag(id, data),
    onSuccess: async () => {
      setReview(null);
      setNote("");
      await client.invalidateQueries({ queryKey: ["flags"] });
    },
  });
  function mark(flag: FlaggedItem, action: "verified" | "review") {
    update.mutate({
      id: flag.id,
      data: {
        status: action === "verified" ? "resolved" : "open",
        reviewerNote:
          action === "verified" ? "Marked verified by demo reviewer." : "Needs legal review.",
      },
    });
  }
  function submitDocument(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    create.mutate({
      title: String(f.get("title")),
      type: String(f.get("type")) as DocumentMetadataRequest["type"],
      unitId: String(f.get("unit")),
      citation: String(f.get("citation")),
      courtOrBody: String(f.get("body")),
      year: Number(f.get("year")),
      licenceNote: String(f.get("licence")),
      sourceUrl: String(f.get("url")),
    });
  }
  if (user?.role !== "admin")
    return (
      <div className="empty-state">
        <ShieldCheck size={30} />
        <h1>Administrator access only</h1>
        <p>
          This review space is reserved for the corpus team. Use the demo role switcher to explore
          it.
        </p>
        <Link to="/app" search={{ q: "" }} className="ghost">
          Return to Tutor
        </Link>
      </div>
    );
  return (
    <div className="page-content admin-page">
      <span className="eyebrow">CARE FOR THE CORPUS</span>
      <div className="admin-title">
        <div>
          <h1>Admin Review</h1>
          <p className="muted">Good answers begin with well-kept sources.</p>
        </div>
        <span className="neutral-badge">Administrator</span>
      </div>
      <div className="admin-toolbar">
        <div className="segmented">
          <button
            className={tab !== "flags" ? "selected" : ""}
            onClick={() => navigate({ search: { tab: "documents" } })}
          >
            <FileText size={15} />
            Documents Corpus
          </button>
          <button
            className={tab === "flags" ? "selected" : ""}
            onClick={() => navigate({ search: { tab: "flags" } })}
          >
            <Flag size={15} />
            Flagged Answers
            {flags.data?.filter((f) => f.status === "open").length
              ? ` (${flags.data.filter((f) => f.status === "open").length})`
              : ""}
          </button>
        </div>
        {tab !== "flags" && (
          <button className="ghost" onClick={() => setAdd(true)}>
            <Plus size={16} />
            Add Document Metadata
          </button>
        )}
      </div>
      {tab !== "flags" ? (
        documents.isLoading ? (
          <Loading label="Loading corpus metadata…" />
        ) : documents.isError ? (
          <ErrorState error={documents.error} retry={() => documents.refetch()} />
        ) : (
          <>
            <div className="admin-notice">
              <ShieldCheck size={18} />
              <p>
                Demo metadata only. Adding a document does not upload, index, or verify its
                contents. Licensing must be confirmed before live use.
              </p>
            </div>
            <div className="document-list">
              {documents.data?.map((doc) => (
                <article className="document-card" key={doc.id}>
                  <div className="document-icon">
                    <FileText size={22} />
                  </div>
                  <div className="document-details">
                    <div className="document-heading">
                      <h2>{doc.title}</h2>
                      <span className="neutral-badge">
                        {doc.status === "indexed" ? "Indexed" : "Pending review"}
                      </span>
                    </div>
                    <p className="mono">
                      {doc.citation} · {doc.courtOrBody} · {doc.year}
                    </p>
                    <div className="document-metadata">
                      <span>
                        {doc.type === "case"
                          ? "Case"
                          : doc.type === "statute"
                            ? "Statute"
                            : "Constitution"}
                      </span>
                      <span>
                        {doc.unitId === "contract" ? "Law of Contract" : "Constitutional Law"}
                      </span>
                      <span>{doc.chunkCount} indexed passages</span>
                    </div>
                    <p className="micro">Licence note: {doc.licenceNote}</p>
                    <div className="document-bottom">
                      <span className="micro">Last checked: {doc.lastCheckedAt}</span>
                      <External href={doc.sourceUrl}>Source</External>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            {!documents.data?.length && (
              <div className="empty-state">
                <h2>No documents yet</h2>
                <p>Add metadata for your first source.</p>
              </div>
            )}
          </>
        )
      ) : flags.isLoading ? (
        <Loading label="Loading flagged answers…" />
      ) : flags.isError ? (
        <ErrorState error={flags.error} retry={() => flags.refetch()} />
      ) : (
        <div className="flag-list">
          {!flags.data?.length ? (
            <div className="empty-state">
              <ShieldCheck size={30} />
              <h2>A clear review queue.</h2>
              <p>Answers flagged by students will appear here for a closer look.</p>
              <Link to="/app" search={{ q: "" }} className="ghost">
                Explore the Tutor
              </Link>
            </div>
          ) : (
            flags.data.map((f) => (
              <article className="flag-card" key={f.id}>
                <div className="flag-heading">
                  <span className="neutral-badge">
                    {f.status === "resolved" ? "Resolved" : "Open review"}
                  </span>
                  <span className="micro">{f.createdAt.slice(0, 10)}</span>
                </div>
                <h2>{f.question}</h2>
                <p className="flag-snippet">{f.answerPreview}</p>
                <p>
                  <span className="muted">Reason:</span> {f.reason.replaceAll("_", " ")}
                </p>
                <p>
                  <span className="muted">Student notes:</span>{" "}
                  {f.studentNotes || "No additional notes."}
                </p>
                {f.reviewerNote && <p className="review-note">Reviewer: {f.reviewerNote}</p>}
                <div className="answer-actions">
                  <button
                    className="ghost"
                    disabled={update.isPending}
                    onClick={() => mark(f, "verified")}
                  >
                    Mark Verified
                  </button>
                  <button
                    className="ghost"
                    disabled={update.isPending}
                    onClick={() => mark(f, "review")}
                  >
                    Needs Legal Review
                  </button>
                  <button
                    className="ghost"
                    onClick={() => {
                      setReview(f);
                      setNote(f.reviewerNote ?? "");
                    }}
                  >
                    Resolve with Correction Note
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      )}
      {update.isError && (
        <p role="alert" className="form-error">
          {update.error.message}
        </p>
      )}
      {add && (
        <Modal title="Add document metadata" onClose={() => setAdd(false)}>
          <p className="muted">
            Record a source for review. This demo does not process or store uploaded files.
          </p>
          <form onSubmit={submitDocument}>
            <label>
              Title
              <input name="title" required />
            </label>
            <div className="form-row">
              <label>
                Type
                <select name="type">
                  <option value="statute">Statute</option>
                  <option value="case">Case</option>
                  <option value="constitution">Constitution</option>
                </select>
              </label>
              <label>
                Unit
                <select name="unit">
                  <option value="contract">Law of Contract</option>
                  <option value="constitutional">Constitutional Law</option>
                </select>
              </label>
            </div>
            <label>
              Citation
              <input name="citation" required placeholder="e.g. Cap. 23, s. 2(1)" />
            </label>
            <div className="form-row">
              <label>
                Court / body
                <input name="body" required />
              </label>
              <label>
                Year
                <input
                  name="year"
                  type="number"
                  min="1800"
                  max="2100"
                  required
                  defaultValue="2026"
                />
              </label>
            </div>
            <label>
              Official source URL
              <input name="url" type="url" required placeholder="https://new.kenyalaw.org/..." />
            </label>
            <label>
              Licence note
              <input name="licence" required placeholder="Licence or educational use terms" />
            </label>
            <label>
              Raw text / PDF <span className="muted">(picker preview only)</span>
              <input name="file" type="file" accept=".pdf,.txt" />
            </label>
            <p className="micro">
              The selected file is not uploaded or retained. Only the metadata above is added.
            </p>
            {create.isError && (
              <p role="alert" className="form-error">
                {create.error.message}
              </p>
            )}
            <button className="ink-button" disabled={create.isPending}>
              {create.isPending ? "Adding…" : "Add for review"}
            </button>
          </form>
        </Modal>
      )}
      {review && (
        <Modal title="Resolve with a correction note" onClose={() => setReview(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              update.mutate({ id: review.id, data: { status: "resolved", reviewerNote: note } });
            }}
          >
            <p>{review.question}</p>
            <label>
              Correction / reviewer note
              <textarea required rows={5} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <button className="ink-button" disabled={update.isPending}>
              {update.isPending ? "Saving…" : "Resolve answer"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
