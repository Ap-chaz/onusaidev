import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Layers, Network } from "lucide-react";
import { api } from "@/services/api";
import type { CaseBrief } from "@/types/api";
import { External, Modal } from "../common";
import { ReviewedBadge, TreatmentPill } from "../tutor/source-card";

const BRIEF_SUBHEADING_RE =
  /^(?:Arguments?|Principles?\s+Established|Key\s+Principles?|Legal\s+Principles?|Exceptions?|Court'?s?\s+Reasoning|Reasoning|Judgment|Decision|Significance|Background|Conclusion|Dissent(?:ing\s+Opinion)?|Majority|Concurring|[A-Z][A-Za-z0-9'’.-]+(?:\s+[A-Z][A-Za-z0-9'’.-]+){0,3}'s\s+Arguments?|[A-Z][A-Za-z0-9'’\s/&-]{2,40}):?$/;

function isBriefSubheading(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 60) return false;
  if (/^(?:Arguments?|Principles?\s+Established|Key\s+Principles?|Legal\s+Principles?|Exceptions?|Court'?s?\s+Reasoning|Reasoning|Judgment|Decision|Significance|Background|Conclusion|Dissent(?:ing\s+Opinion)?|Majority|Concurring)\s*:?$/i.test(t)) {
    return true;
  }
  if (/'s\s+Arguments?:?$/i.test(t) || /^(?:Plaintiff|Defendant|Appellant|Respondent|Claimant|Prosecution|Defence)'?s?\s+Arguments?:?$/i.test(t)) {
    return true;
  }
  // Any short capitalized label ending with a colon (e.g. "Rule:", "Issue 1:")
  if (/^[A-Z][A-Za-z0-9'’\s/&-]{2,45}:$/.test(t) && !t.includes(".")) {
    return true;
  }
  return BRIEF_SUBHEADING_RE.test(t) && t.endsWith(":");
}

function renderBriefSection(text: string) {
  return text.split("\n").map((raw, i) => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (isBriefSubheading(trimmed)) {
      return (
        <h4 key={i} className="brief-subheading">
          {trimmed}
        </h4>
      );
    }
    if (trimmed.startsWith("**") && trimmed.endsWith("**") && trimmed.length > 4) {
      return (
        <h4 key={i} className="brief-subheading">
          {trimmed.slice(2, -2)}
        </h4>
      );
    }
    return <p key={i}>{trimmed}</p>;
  });
}

export function BriefDetail({ brief, onClose }: { brief: CaseBrief; onClose: () => void }) {
  const client = useQueryClient();
  const cards = useMutation({
    mutationFn: () => api.flashcardsFromBrief(brief.id),
    onSuccess: () => client.invalidateQueries({ queryKey: ["flashcards"] }),
  });
  useEffect(() => {
    api.markBriefStudied(brief.id).then(() => client.invalidateQueries({ queryKey: ["progress"] })).catch(() => {});
  }, [brief.id, client]);
  return (
    <Modal title={brief.caseName} onClose={onClose}>
      <p className="mono muted">
        {brief.citation} · {brief.court} · {brief.year}
      </p>
      <div className="source-badges">
        <TreatmentPill status={brief.treatmentStatus} note={brief.treatmentNote} />
        <ReviewedBadge by={brief.reviewedBy} />
      </div>
      {brief.treatmentNote && <p className="micro treatment-note">{brief.treatmentNote}</p>}
      <div className="brief-detail">
        {[
          { title: "Facts", text: brief.facts },
          { title: "Procedural History", text: brief.proceduralHistory },
          { title: "Issues", text: brief.issues.join("\n") },
          { title: "Holding", text: brief.holding },
          { title: "Ratio Decidendi", text: brief.ratioDecidendi },
          { title: "Statutes & Cases Cited", text: brief.statutesAndCasesCited.join("\n") || "None recorded." },
        ].map((s) => (
          <section key={s.title}>
            <h3>{s.title}</h3>
            {renderBriefSection(s.text)}
          </section>
        ))}
      </div>
      <External href={brief.sourceUrl}>Open original authority{brief.sourceUrl.includes("/search/") ? " (search)" : ""}</External>
      <p className="micro">Case summary, not a verbatim judgment · Last checked: {brief.lastCheckedAt}</p>
      <div className="answer-actions">
        <Link className="ghost" to="/app" search={{ q: `Explain ${brief.caseName} ${brief.citation}` }}>
          Discuss in Tutor <ArrowUpRight size={15} />
        </Link>
        <button className="ghost" disabled={cards.isPending || cards.isSuccess} onClick={() => cards.mutate()}>
          <Layers size={15} />
          {cards.isSuccess ? (cards.data.created ? "Flashcard added" : "Already in your deck") : "Turn into Flashcards"}
        </button>
        <Link className="ghost" to="/app/briefs" search={{ tab: "graph", unit: "all", q: "", case: "", node: brief.id }}>
          <Network size={15} /> Citation Graph
        </Link>
      </div>
      {cards.isError && <p role="alert" className="form-error">{cards.error.message}</p>}
    </Modal>
  );
}
