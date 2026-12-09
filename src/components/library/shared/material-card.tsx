import { Link } from "@tanstack/react-router";
import { Bookmark, BookmarkCheck, Download, FileText, Lock, Eye } from "lucide-react";
import type { LearningMaterial } from "@/types/library";
import { categoryLabel } from "@/types/library";
import { formatBytes, formatDate } from "./format";

export function MaterialCard({
  material,
  unitName,
  saved = false,
  locked = false,
  onToggleSave,
  saving = false,
}: {
  material: LearningMaterial;
  unitName: string;
  saved?: boolean;
  locked?: boolean;
  onToggleSave?: () => void;
  saving?: boolean;
}) {
  const canDownload = !locked && Boolean(material.previewUrl);
  return (
    <article className="material-card">
      <div className="material-card-head">
        <span className="material-icon" aria-hidden="true">
          <FileText size={17} />
        </span>
        <span className="micro">{categoryLabel(material.category).toUpperCase()}</span>
        {material.status === "draft" && <span className="tag tag-draft">Draft</span>}
      </div>
      <h3>
        <Link
          to="/app/library/material/$materialId"
          params={{ materialId: material.id }}
          className="material-title"
        >
          {material.title}
        </Link>
      </h3>
      <p className="material-description">{material.description}</p>
      <div className="material-meta">
        <span>{unitName}</span>
        <span>Added {formatDate(material.uploadedAt)}</span>
        <span>PDF · {formatBytes(material.file.sizeBytes)}</span>
        {material.lectureDate && <span>Lecture {formatDate(material.lectureDate)}</span>}
      </div>
      <div className="material-card-foot">
        <span className={`tag ${material.access === "premium" ? "tag-premium" : "tag-free"}`}>
          {material.access === "premium" && <Lock size={11} aria-hidden="true" />}
          {material.access === "premium" ? (locked ? "Premium · locked" : "Premium") : "Free"}
        </span>
        <span className="material-actions">
          <Link
            to="/app/library/material/$materialId"
            params={{ materialId: material.id }}
            className="ghost vault-action"
          >
            <Eye size={14} /> {locked ? "Details" : "Preview"}
          </Link>
          {canDownload ? (
            <a href={material.previewUrl} download={material.file.name} className="ghost vault-action">
              <Download size={14} /> Download
            </a>
          ) : (
            <button
              type="button"
              className="ghost vault-action"
              disabled
              title={
                locked
                  ? "Unlock premium access to download this document."
                  : "No file is attached to this demo record."
              }
            >
              <Download size={14} /> Download
            </button>
          )}
          {onToggleSave && (
            <button
              type="button"
              className={`ghost vault-action ${saved ? "is-saved" : ""}`}
              aria-pressed={saved}
              disabled={saving}
              onClick={onToggleSave}
            >
              {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
              {saved ? "Saved" : "Save"}
            </button>
          )}
        </span>
      </div>
    </article>
  );
}
