import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileText, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { ErrorState, Loading, Modal } from "@/components/common";
import { libraryApi } from "@/services/library-api";
import { categoryLabel, type LearningMaterial } from "@/types/library";
import { formatBytes, formatDate } from "../shared/format";

type QueueFilter = "pending" | "failed_index" | "rejected";

export function ReviewQueue() {
  const client = useQueryClient();
  const materials = useQuery({
    queryKey: ["library-admin-materials"],
    queryFn: () => libraryApi.getMaterials({ includeDrafts: true }),
  });
  const units = useQuery({ queryKey: ["library-units"], queryFn: libraryApi.getAcademicUnits });

  const [filter, setFilter] = useState<QueueFilter>("pending");
  const [rejecting, setRejecting] = useState<LearningMaterial | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [indexError, setIndexError] = useState("");

  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["library-admin-materials"] });
    await client.invalidateQueries({ queryKey: ["library-materials"] });
    await client.invalidateQueries({ queryKey: ["library-overview"] });
    await client.invalidateQueries({ queryKey: ["library-my-uploads"] });
  };

  const approve = useMutation({
    mutationFn: (id: string) => libraryApi.approveMaterial(id),
    onSuccess: async (res) => {
      if (res.indexingError) {
        setIndexError(
          `Approved “${res.data.title}”, but indexing failed: ${res.indexingError}. Use Retry indexing below.`,
        );
        setNotice("");
      } else {
        setIndexError("");
        setNotice(`Approved and indexed “${res.data.title}”.`);
      }
      await refresh();
    },
  });

  const retryIndex = useMutation({
    mutationFn: (id: string) => libraryApi.retryIndexing(id),
    onSuccess: async (res) => {
      if (res.indexingError) {
        setIndexError(`Retry indexing failed for “${res.data.title}”: ${res.indexingError}`);
      } else {
        setIndexError("");
        setNotice(`Successfully indexed “${res.data.title}” into the Onus AI corpus.`);
      }
      await refresh();
    },
  });

  const reject = useMutation({
    mutationFn: ({ id, reasonText }: { id: string; reasonText: string }) =>
      libraryApi.rejectMaterial(id, reasonText),
    onSuccess: async (updated) => {
      setRejecting(null);
      setReason("");
      setIndexError("");
      setNotice(`Rejected “${updated.title}” and removed any indexed chunks.`);
      await refresh();
    },
  });

  const unitName = (id: string) => units.data?.find((u) => u.id === id)?.name ?? id;

  const counts = useMemo(() => {
    const list = materials.data ?? [];
    return {
      pending: list.filter((m) => m.reviewStatus === "pending").length,
      failed_index: list.filter(
        (m) => m.reviewStatus === "approved" && m.indexingStatus === "failed",
      ).length,
      rejected: list.filter((m) => m.reviewStatus === "rejected").length,
    };
  }, [materials.data]);

  const items = useMemo(() => {
    const list = materials.data ?? [];
    if (filter === "pending") return list.filter((m) => m.reviewStatus === "pending");
    if (filter === "failed_index") {
      return list.filter((m) => m.reviewStatus === "approved" && m.indexingStatus === "failed");
    }
    return list.filter((m) => m.reviewStatus === "rejected");
  }, [materials.data, filter]);

  if (materials.isLoading || units.isLoading) return <Loading label="Loading review queue…" />;
  if (materials.isError) return <ErrorState error={materials.error} retry={() => materials.refetch()} />;

  const mutationError = approve.error ?? retryIndex.error ?? reject.error;

  return (
    <div>
      <div className="vault-admin-head">
        <div>
          <h2 className="section-title">Student upload review queue</h2>
          <p className="muted">
            Student-submitted PDFs stay hidden and unindexed until an admin previews and approves
            them.
          </p>
        </div>
      </div>

      <div className="segmented" role="tablist" aria-label="Review queue filter" style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={filter === "pending" ? "selected" : ""}
          onClick={() => setFilter("pending")}
        >
          Pending ({counts.pending})
        </button>
        <button
          type="button"
          className={filter === "failed_index" ? "selected" : ""}
          onClick={() => setFilter("failed_index")}
        >
          Indexing failed ({counts.failed_index})
        </button>
        <button
          type="button"
          className={filter === "rejected" ? "selected" : ""}
          onClick={() => setFilter("rejected")}
        >
          Rejected ({counts.rejected})
        </button>
      </div>

      {notice && (
        <p role="status" className="form-notice vault-notice">
          {notice}
        </p>
      )}
      {indexError && (
        <p role="alert" className="form-error">
          {indexError}
        </p>
      )}
      {mutationError && (
        <p role="alert" className="form-error">
          {mutationError.message}
        </p>
      )}

      {items.length === 0 ? (
        <div className="empty-state compact">
          <ShieldCheck size={26} />
          <h2>Nothing in this queue</h2>
          <p>
            {filter === "pending"
              ? "All student lecture note submissions have been reviewed."
              : filter === "failed_index"
                ? "No approved uploads have failed corpus indexing."
                : "No rejected uploads."}
          </p>
        </div>
      ) : (
        <div className="document-list">
          {items.map((material) => (
            <article className="document-card" key={material.id}>
              <span className="document-icon" aria-hidden="true">
                <FileText size={19} />
              </span>
              <div className="document-details">
                <div className="document-heading">
                  <h2>{material.title}</h2>
                  <span
                    className={`tag ${
                      material.reviewStatus === "approved"
                        ? "tag-published"
                        : material.reviewStatus === "rejected"
                          ? "tag-rejected"
                          : "tag-draft"
                    }`}
                  >
                    {material.reviewStatus === "approved"
                      ? "Approved"
                      : material.reviewStatus === "rejected"
                        ? "Rejected"
                        : "Pending review"}
                  </span>
                  {material.uploaderRole === "student" && (
                    <span className="tag">Student notes</span>
                  )}
                </div>
                <p className="muted" style={{ margin: "6px 0" }}>
                  {material.description}
                </p>
                <p className="document-metadata">
                  <span>{unitName(material.unitId)}</span>
                  <span>{categoryLabel(material.category)}</span>
                  <span>
                    {material.file.name} · {formatBytes(material.file.sizeBytes)}
                  </span>
                  <span>Uploaded {formatDate(material.uploadedAt)}</span>
                </p>
                {material.rejectionReason && (
                  <p className="field-error" style={{ marginTop: 6 }}>
                    Rejection reason: {material.rejectionReason}
                  </p>
                )}
                {material.indexingStatus === "failed" && material.indexingError && (
                  <p className="field-error" style={{ marginTop: 6 }}>
                    Indexing error: {material.indexingError}
                  </p>
                )}
                <div className="vault-row-actions">
                  <Link
                    to="/app/library/material/$materialId"
                    params={{ materialId: material.id }}
                    className="ghost"
                  >
                    <FileText size={14} /> Preview PDF
                  </Link>
                  {material.reviewStatus !== "approved" && (
                    <button
                      type="button"
                      className="ink-button"
                      style={{ width: "auto", minHeight: 36, padding: "7px 14px", gap: 6 }}
                      disabled={approve.isPending}
                      onClick={() => approve.mutate(material.id)}
                    >
                      <CheckCircle2 size={14} /> Approve & Publish
                    </button>
                  )}
                  {material.reviewStatus === "approved" &&
                    material.indexingStatus === "failed" && (
                      <button
                        type="button"
                        className="ink-button"
                        style={{ width: "auto", minHeight: 36, padding: "7px 14px", gap: 6 }}
                        disabled={retryIndex.isPending}
                        onClick={() => retryIndex.mutate(material.id)}
                      >
                        <RefreshCw size={14} /> Retry indexing
                      </button>
                    )}
                  {material.reviewStatus !== "rejected" && (
                    <button
                      type="button"
                      className="ghost danger"
                      disabled={reject.isPending}
                      onClick={() => {
                        setRejecting(material);
                        setReason(material.rejectionReason ?? "");
                      }}
                    >
                      <XCircle size={14} /> Reject
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {rejecting && (
        <Modal title={`Reject “${rejecting.title}”`} onClose={() => setRejecting(null)}>
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              reject.mutate({ id: rejecting.id, reasonText: reason.trim() });
            }}
          >
            <p className="muted" style={{ marginTop: 0 }}>
              The uploader will see this reason in <strong>My uploads</strong>, and any indexed
              chunks will be removed from the corpus.
            </p>
            <label className="field">
              <span>Rejection reason</span>
              <textarea
                rows={3}
                required
                minLength={3}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Unreadable scan, wrong unit selected, or unrelated content."
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="ghost" onClick={() => setRejecting(null)}>
                Cancel
              </button>
              <button
                type="submit"
                className="ink-button"
                disabled={reject.isPending || reason.trim().length < 3}
              >
                {reject.isPending ? "Rejecting…" : "Confirm rejection"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
