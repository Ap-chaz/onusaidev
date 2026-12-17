import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  CloudDownload,
  Network,
  ShieldCheck,
} from "lucide-react";
import { api } from "@/services/api";
import { savedQuery } from "@/lib/onus";
import type { SourceCitation, TreatmentStatus } from "@/types/api";
import { External } from "../common";

const TREATMENT: Record<TreatmentStatus, string> = {
  followed: "Followed",
  distinguished: "Distinguished / Narrowed",
  overruled: "Overruled",
  good_law: "Good law",
};

const INTERNAL_NOTE_CITATION_RE =
  /\b(?:jkuat|kabarak|githii\s+mweru|muchangi|gpr\s*\d+|lsc\s*\d+|llb\s*[i1-4]+\s*notes|law\s+of\s+tort\s+notes|constitutional\s+law\s*\d*\s*notes|study\s+notes)\b/i;

function formatPublicCitation(citation?: string | null): string {
  const raw = (citation ?? "").trim();
  if (!raw) return "Citation pending review";
  if (INTERNAL_NOTE_CITATION_RE.test(raw)) return "Kenyan LLB Doctrinal Authority";
  return raw;
}

const WEIGHT_LABELS: Record<string, string> = {
  binding_kenya: "Binding (KE)",
  received_common_law: "Received Common Law",
  persuasive_comparative: "Persuasive",
  doctrinal_theory: "Doctrine",
};

export function JurisdictionBadge({
  jurisdiction,
  authorityWeight,
}: {
  jurisdiction?: string | undefined;
  authorityWeight?: string | undefined;
}) {
  if (!jurisdiction && !authorityWeight) return null;
  const jur = jurisdiction ? jurisdiction.toUpperCase() : "KE";
  const weightLabel = authorityWeight
    ? (WEIGHT_LABELS[authorityWeight] ?? authorityWeight)
    : undefined;
  const label =
    jur === "KE" && authorityWeight === "binding_kenya"
      ? "KE · Binding"
      : weightLabel
        ? `${jur} · ${weightLabel}`
        : jur;
  return (
    <span
      className={`jurisdiction-badge weight-${authorityWeight ?? "binding_kenya"}`}
      title={`Jurisdiction: ${jur}${weightLabel ? ` (${weightLabel})` : ""}`}
    >
      {label}
    </span>
  );
}
export function TreatmentPill({
  status,
  note,
}: {
  status?: TreatmentStatus | undefined;
  note?: string | undefined;
}) {
  if (!status) return null;
  return (
    <span className={`treatment treatment-${status}`} title={note}>
      {TREATMENT[status]}
    </span>
  );
}
export function ReviewedBadge({ by }: { by?: string | undefined }) {
  return by ? (
    <span className="reviewed-badge" title={`Reviewed by ${by}`}>
      <ShieldCheck size={11} />
      Reviewed by {by}
    </span>
  ) : null;
}
/** Source card with treatment status, bookmark, offline save and citation-graph link. */
export function SourceCard({
  source,
  id,
  highlighted,
  defaultOpen,
}: {
  source: SourceCitation;
  id?: string;
  highlighted?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  const client = useQueryClient();
  const saved = useQuery(savedQuery);
  const bookmarked = saved.data?.bookmarks.some((b) => b.id === source.id) ?? false;
  const offline = saved.data?.offlineSources.includes(source.id) ?? false;
  const refresh = () => client.invalidateQueries({ queryKey: ["saved"] });
  const bookmark = useMutation({
    mutationFn: () => api.toggleBookmark(source.id),
    onSuccess: refresh,
  });
  const keep = useMutation({
    mutationFn: () => api.toggleOfflineSource(source.id),
    onSuccess: refresh,
  });
  return (
    <div id={id} className={`source-card ${highlighted || open ? "highlighted" : ""}`}>
      <button className="source-card-heading" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="source-index mono">[{source.index || "•"}]</span>
        <span>{source.title}</span>
        <ChevronDown size={16} />
      </button>
      <div className="source-badges">
        {source.type === "theory" ? (
          <span className="treatment">Theory / Doctrine</span>
        ) : (
          <TreatmentPill status={source.treatmentStatus} note={source.treatmentNote} />
        )}
        <JurisdictionBadge
          jurisdiction={source.jurisdiction}
          authorityWeight={source.authorityWeight}
        />
        <ReviewedBadge by={source.reviewedBy} />
      </div>
      {source.treatmentNote && <p className="micro treatment-note">{source.treatmentNote}</p>}
      <p className="source-meta mono">
        {formatPublicCitation(source.citation)} ·{" "}
        {source.court ??
          (source.type === "theory"
            ? "Legal Theory & Jurisprudence"
            : source.type === "institution"
              ? "Institution / Lecturer Material"
              : source.type === "case"
                ? "English common law, applied in Kenya via s.2(1) Law of Contract Act"
                : "Parliament of Kenya")}{" "}
        · {source.year}
        <br />
        {source.paragraphRef} · Last checked:{" "}
        {source.reviewStatus === "pending_review" ? "Not yet reviewed" : source.lastCheckedAt}
      </p>
      <p className="micro source-kind">
        {source.type === "theory"
          ? "Jurisprudential theory & doctrine notes."
          : "Corpus summary, not a verbatim extract. Verify against the official source."}
      </p>
      <p className="source-excerpt">
        {open
          ? `${source.excerpt}${source.ratio && !source.excerpt.includes(source.ratio) ? `\n\n${source.ratio}` : ""}`
          : source.excerpt.slice(0, 220) + (source.excerpt.length > 220 ? "…" : "")}
      </p>
      <div className="source-actions">
        <button
          className={`chip-button ${offline ? "on" : ""}`}
          aria-pressed={offline}
          disabled={keep.isPending}
          onClick={() => keep.mutate()}
        >
          <CloudDownload size={13} />
          {offline ? "Saved offline" : "Save Offline"}
        </button>
        <button
          className={`chip-button ${bookmarked ? "on" : ""}`}
          aria-pressed={bookmarked}
          disabled={bookmark.isPending}
          onClick={() => bookmark.mutate()}
        >
          {bookmarked ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
          {bookmarked ? "Bookmarked" : "Bookmark"}
        </button>
        <Link
          className="chip-button"
          to="/app/briefs"
          search={{ tab: "graph", unit: "all", q: "", case: "", node: source.id }}
        >
          <Network size={13} />
          View in Citation Graph
        </Link>
        <External href={source.sourceUrl}>
          Open official source{source.sourceUrl.includes("/search/") ? " (search)" : ""}
        </External>
      </div>
    </div>
  );
}
