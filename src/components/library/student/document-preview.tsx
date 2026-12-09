import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Download,
  FileQuestion,
  FileText,
  Lock,
  Unlock,
} from "lucide-react";
import { ErrorState, Loading } from "@/components/common";
import { libraryApi } from "@/services/library-api";
import { categoryLabel } from "@/types/library";
import { formatBytes, formatDate } from "../shared/format";

export function DocumentPreview({ materialId }: { materialId: string }) {
  const client = useQueryClient();
  const material = useQuery({
    queryKey: ["library-material", materialId],
    queryFn: () => libraryApi.getMaterialById(materialId),
  });
  const units = useQuery({ queryKey: ["library-units"], queryFn: libraryApi.getAcademicUnits });
  const years = useQuery({ queryKey: ["library-years"], queryFn: () => libraryApi.getYears() });
  const semesters = useQuery({
    queryKey: ["library-semesters"],
    queryFn: () => libraryApi.getSemesters(),
  });
  const saved = useQuery({ queryKey: ["library-saved"], queryFn: libraryApi.getSavedMaterials });
  const entitlements = useQuery({
    queryKey: ["library-entitlements"],
    queryFn: libraryApi.getEntitlements,
  });
  const [notice, setNotice] = useState("");

  const save = useMutation({
    mutationFn: ({ isSaved }: { isSaved: boolean }) =>
      isSaved ? libraryApi.removeSavedMaterial(materialId) : libraryApi.saveMaterial(materialId),
    onSuccess: async (data) => {
      client.setQueryData(["library-saved"], data);
      await client.invalidateQueries({ queryKey: ["library-saved"] });
    },
  });

  if (material.isLoading || units.isLoading) return <Loading label="Opening the document…" />;
  if (material.isError)
    return (
      <div className="page-content wide">
        <ErrorState error={material.error} retry={() => material.refetch()} />
        <Link to="/app/library" search={{ tab: "browse", unit: "", q: "" }} className="ghost">
          <ArrowLeft size={14} /> Back to the Academic Library
        </Link>
      </div>
    );
  if (!material.data) return null;

  const doc = material.data;
  const unit = units.data?.find((candidate) => candidate.id === doc.unitId);
  const yearLabel = years.data?.find((year) => year.id === doc.yearId)?.label ?? doc.yearId;
  const semesterLabel =
    semesters.data?.find((semester) => semester.id === doc.semesterId)?.label ?? doc.semesterId;
  const premiumUnlocked = entitlements.data?.premiumUnlocked ?? false;
  const locked = doc.access === "premium" && !premiumUnlocked;
  const isSaved = (saved.data ?? []).some((entry) => entry.materialId === doc.id);

  return (
    <div className="page-content wide vault-page vault-preview-page">
      <Link
        to="/app/library"
        search={{ tab: "browse", unit: doc.unitId, q: "" }}
        className="ghost vault-back"
      >
        <ArrowLeft size={15} /> Back to {unit?.name ?? "the Academic Library"}
      </Link>

      <div className="vault-preview-head">
        <div>
          <span className="eyebrow">ACADEMIC LIBRARY · PDF DOCUMENT</span>
          <h1>{doc.title}</h1>
          <p className="muted page-description">{doc.description}</p>
          <p className="micro vault-preview-meta">
            {unit?.name ?? doc.unitId} · {yearLabel} · {semesterLabel} ·{" "}
            {categoryLabel(doc.category)} · PDF · {formatBytes(doc.file.sizeBytes)} · added{" "}
            {formatDate(doc.uploadedAt)}
          </p>
        </div>
        <span className={`tag ${doc.access === "premium" ? "tag-premium" : "tag-free"}`}>
          {doc.access === "premium" && <Lock size={11} aria-hidden="true" />}
          {doc.access === "premium" ? "Premium" : "Free"}
        </span>
      </div>

      <div className="vault-preview-actions">
        <button
          className={`ghost ${isSaved ? "is-saved" : ""}`}
          aria-pressed={isSaved}
          disabled={save.isPending}
          onClick={() => save.mutate({ isSaved })}
        >
          {isSaved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
          {isSaved ? "Saved to my library" : "Save to my library"}
        </button>
        {!locked && doc.previewUrl ? (
          <a href={doc.previewUrl} download={doc.file.name} className="ghost">
            <Download size={15} /> Download PDF
          </a>
        ) : (
          <button
            className="ghost"
            disabled
            title={locked ? "Unlock premium access to download." : "No file is attached to this demo record."}
          >
            <Download size={15} /> Download PDF
          </button>
        )}
        {save.isError && (
          <p role="alert" className="form-error">
            {save.error.message}
          </p>
        )}
      </div>

      {locked ? (
        <section className="vault-locked" aria-label="Premium access required">
          <Lock size={26} aria-hidden="true" />
          <h2>Premium material</h2>
          <p>
            This document is part of the premium shelf. The title and description stay visible, but
            the file requires an entitlement.
          </p>
          <button
            className="ink-button"
            onClick={() =>
              setNotice(
                "Premium checkout is not part of this demo. The payment gateway and entitlement checks arrive with the backend phase.",
              )
            }
          >
            <Unlock size={15} /> Get access
          </button>
          {notice && (
            <p role="status" className="form-notice vault-notice">
              {notice}
            </p>
          )}
          <p className="micro">No payment is taken and no access is granted in the demo.</p>
        </section>
      ) : doc.previewUrl ? (
        <section className="vault-viewer" aria-label={`PDF preview of ${doc.title}`}>
          <iframe src={doc.previewUrl} title={doc.file.name} />
          <p className="micro">
            Sample PDF supplied with the demo. A real deployment loads the file from an authorised,
            short-lived storage URL.
          </p>
        </section>
      ) : (
        <section className="empty-state vault-unavailable" aria-label="Preview unavailable">
          <FileQuestion size={30} />
          <h2>Preview is not available</h2>
          <p>
            This demo record stores metadata only. The selected PDF was never uploaded, so there is
            nothing to display. The viewer will load documents from secure storage once the backend
            exists.
          </p>
          <p className="micro">
            <FileText size={12} aria-hidden="true" /> Recorded file: {doc.file.name} ·{" "}
            {formatBytes(doc.file.sizeBytes)}
          </p>
        </section>
      )}

      <section className="vault-preview-info" aria-label="Document information">
        <h2 className="section-title">Document information</h2>
        <dl className="vault-details">
          <dt>Title</dt>
          <dd>{doc.title}</dd>
          <dt>Academic unit</dt>
          <dd>
            {unit?.name ?? doc.unitId} {unit ? `(${unit.code})` : ""}
          </dd>
          <dt>Year and semester</dt>
          <dd>
            {yearLabel} · {semesterLabel}
          </dd>
          <dt>Category</dt>
          <dd>{categoryLabel(doc.category)}</dd>
          <dt>Lecture date</dt>
          <dd>{doc.lectureDate ? formatDate(doc.lectureDate) : "Not given"}</dd>
          <dt>File</dt>
          <dd>
            {doc.file.name} · {formatBytes(doc.file.sizeBytes)} · PDF
          </dd>
          <dt>Uploaded</dt>
          <dd>{formatDate(doc.uploadedAt)}</dd>
          <dt>Downloads</dt>
          <dd>{doc.downloads} (demo figure)</dd>
        </dl>
      </section>
    </div>
  );
}
