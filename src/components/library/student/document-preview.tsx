import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Download,
  ExternalLink,
  FileQuestion,
  FileText,
  Lock,
  Unlock,
} from "lucide-react";
import { ErrorState, Loading } from "@/components/common";
import { useIsMobile } from "@/hooks/use-mobile";
import { libraryApi, USE_MOCK_LIBRARY } from "@/services/library-api";
import { categoryLabel } from "@/types/library";
import { formatBytes, formatDate } from "../shared/format";
import { getEquivalentUnitCodes } from "../shared/unit-codes";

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
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState(false);

  const isMobile = useIsMobile();
  const doc = material.data;
  const premiumUnlocked = entitlements.data?.premiumUnlocked ?? false;
  const locked = Boolean(doc && doc.access === "premium" && !premiumUnlocked);

  const previewGrant = useQuery({
    queryKey: ["library-preview", materialId],
    queryFn: () => libraryApi.getMaterialPreviewUrl(materialId),
    enabled: Boolean(!USE_MOCK_LIBRARY && doc && !locked),
    staleTime: 30_000,
    refetchInterval: 45_000,
    retry: false,
  });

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
  if (!doc) return null;

  const unit = units.data?.find((candidate) => candidate.id === doc.unitId);
  const storedInstId =
    typeof window !== "undefined" ? window.sessionStorage.getItem("onus_library_institution") : null;
  const targetCodes = getEquivalentUnitCodes(doc.sharedUnitCode ?? unit?.code);
  const backUnit =
    storedInstId && storedInstId !== "all" && targetCodes.length
      ? (units.data?.find(
          (u) => u.institutionId === storedInstId && targetCodes.includes(u.code),
        ) ?? null)
      : storedInstId === "all"
        ? null
        : unit;
  const yearLabel = years.data?.find((year) => year.id === doc.yearId)?.label ?? doc.yearId;
  const semesterLabel =
    semesters.data?.find((semester) => semester.id === doc.semesterId)?.label ?? doc.semesterId;
  const isSaved = (saved.data ?? []).some((entry) => entry.materialId === doc.id);
  const resolvedPreviewUrl = USE_MOCK_LIBRARY ? doc.previewUrl : previewGrant.data?.url;

  async function handleDownload() {
    setDownloadError("");
    setDownloading(true);
    try {
      const grant = await libraryApi.getMaterialDownloadUrl(doc!.id);
      const anchor = document.createElement("a");
      anchor.href = grant.url;
      anchor.download = grant.file.name;
      anchor.rel = "noopener noreferrer";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      await client.invalidateQueries({ queryKey: ["library-material", materialId] });
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "Could not download PDF.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="page-content wide vault-page vault-preview-page">
      <Link
        to="/app/library"
        search={{ tab: "browse", unit: backUnit?.id ?? "", q: "" }}
        className="ghost vault-back"
      >
        <ArrowLeft size={15} /> Back to {backUnit?.name ?? unit?.name ?? "the Academic Library"}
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
        {!USE_MOCK_LIBRARY && !locked ? (
          <button className="ghost" disabled={downloading} onClick={handleDownload}>
            <Download size={15} /> {downloading ? "Preparing…" : "Download PDF"}
          </button>
        ) : !locked && doc.previewUrl ? (
          <a href={doc.previewUrl} download={doc.file.name} className="ghost">
            <Download size={15} /> Download PDF
          </a>
        ) : (
          <button
            className="ghost"
            disabled
            title={locked ? "Unlock premium access to download." : "No file is attached to this record."}
          >
            <Download size={15} /> Download PDF
          </button>
        )}
        {(save.isError || downloadError) && (
          <p role="alert" className="form-error">
            {downloadError || save.error?.message}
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
                USE_MOCK_LIBRARY
                  ? "Premium checkout is not part of this demo. The payment gateway and entitlement checks arrive with the backend phase."
                  : "An active premium entitlement is required to view or download this material.",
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
          {USE_MOCK_LIBRARY && (
            <p className="micro">No payment is taken and no access is granted in the demo.</p>
          )}
        </section>
      ) : !USE_MOCK_LIBRARY && previewGrant.isLoading ? (
        <Loading label="Authorising secure PDF preview…" />
      ) : !USE_MOCK_LIBRARY && previewGrant.isError ? (
        <ErrorState error={previewGrant.error} retry={() => previewGrant.refetch()} />
      ) : resolvedPreviewUrl ? (
        <section className="vault-viewer" aria-label={`PDF preview of ${doc.title}`}>
          {isMobile ? (
            <div className="vault-mobile-card">
              <div className="vault-mobile-file">
                <span className="vault-mobile-icon" aria-hidden="true">
                  <FileText size={22} />
                </span>
                <div className="vault-mobile-meta">
                  <strong>{doc.file.name}</strong>
                  <span className="micro">
                    PDF document · {formatBytes(doc.file.sizeBytes)}
                  </span>
                </div>
              </div>
              <p className="muted">
                Mobile browsers open PDFs directly in your device’s document viewer.
              </p>
              <a
                href={resolvedPreviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ink-button"
              >
                Open PDF <ExternalLink size={15} />
              </a>
            </div>
          ) : (
            <>
              <div className="vault-viewer-bar">
                <span className="micro">
                  <FileText size={13} aria-hidden="true" /> {doc.file.name} ·{" "}
                  {formatBytes(doc.file.sizeBytes)}
                </span>
                <a
                  href={resolvedPreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ghost vault-open-link"
                >
                  Open in new tab <ExternalLink size={13} />
                </a>
              </div>
              <iframe src={resolvedPreviewUrl} title={doc.file.name} />
            </>
          )}
          <p className="micro">
            {USE_MOCK_LIBRARY
              ? "Sample PDF supplied with the demo. A real deployment loads the file from an authorised, short-lived storage URL."
              : "Served from an authorised, short-lived storage link."}
          </p>
        </section>
      ) : (
        <section className="empty-state vault-unavailable" aria-label="Preview unavailable">
          <FileQuestion size={30} />
          <h2>Preview is not available</h2>
          <p>
            No PDF file is attached to this record yet.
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
          <dd>
            {doc.downloads}
            {USE_MOCK_LIBRARY ? " (demo figure)" : ""}
          </dd>
        </dl>
      </section>
    </div>
  );
}
