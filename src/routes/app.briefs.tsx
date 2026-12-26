import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { BookOpen, Search, ArrowUpRight } from "lucide-react";
import { briefQuery, pageHead } from "@/lib/onus";
import { Loading } from "@/components/common";
import { usePrefs } from "@/components/prefs";
import { PageHead, Tabs, UnitSelector } from "@/components/layout/tabs";
import { ReadingLists } from "@/components/briefs/reading-lists";
import { BriefDetail } from "@/components/briefs/brief-detail";
import { CitationGraph } from "@/components/briefs/citation-graph";
import { ReviewedBadge, TreatmentPill } from "@/components/tutor/source-card";

type Tab = "lists" | "briefs" | "graph";
const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
export const Route = createFileRoute("/app/briefs")({
  validateSearch: (s: Record<string, unknown>) => ({
    tab: (["lists", "briefs", "graph"].includes(str(s["tab"], "")) ? str(s["tab"], "lists") : "lists") as Tab,
    unit: str(s["unit"], "all"),
    q: str(s["q"], ""),
    case: str(s["case"], ""),
    node: str(s["node"], ""),
  }),
  head: () => pageHead("Case Briefs & Graph"),
  component: Briefs,
});
const UNITS = [
  { id: "all", label: "All units" },
  { id: "torts", label: "Law of Torts" },
  { id: "contract", label: "Law of Contract" },
  { id: "social-foundations", label: "Social Foundations of Law" },
  { id: "constitutional", label: "Constitutional Law" },
  { id: "legal-systems", label: "Legal Systems and Methods" },
  { id: "criminal", label: "Criminal Law" },
];
function Briefs() {
  const { data: briefs } = useSuspenseQuery(briefQuery);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { t } = usePrefs();
  const selected = briefs.find((b) => b.id === search.case);
  const set = (patch: Partial<typeof search>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), resetScroll: false });
  const filtered = briefs.filter(
    (b) =>
      (search.unit === "all" || b.unitId === search.unit) &&
      `${b.caseName} ${b.citation}`.toLowerCase().includes(search.q.toLowerCase()),
  );
  return (
    <div className="library page-content wide">
      <PageHead eyebrow="THE CASE BEHIND THE PRINCIPLE" title={t("briefs.heading")} desc="Leading authorities, structured briefs and how they connect. A place to begin your reading." />
      <div className="library-toolbar">
        <Tabs<Tab> label="Briefs sections" active={search.tab} onChange={(tab) => set({ tab })} tabs={[{ id: "lists", label: "Reading Lists" }, { id: "briefs", label: "Case Briefs" }, { id: "graph", label: "Citation Graph" }]} />
        {search.tab !== "graph" && (
          <UnitSelector
            units={UNITS.filter((u) => u.id !== "all")}
            value={search.unit}
            onChange={(unit) => set({ unit })}
            allLabel="All units"
            label="Filter briefs and reading lists by unit"
            inlineCount={3}
          />
        )}
      </div>
      {search.tab === "lists" && (
        <Suspense fallback={<Loading />}>
          <ReadingLists unit={search.unit} openBrief={(id) => set({ case: id })} />
        </Suspense>
      )}
      {search.tab === "briefs" && (
        <>
          <div className="library-toolbar">
            <label className="search-field">
              <Search size={17} />
              <input aria-label="Search case briefs" placeholder="Find a case or citation..." value={search.q} onChange={(e) => set({ q: e.target.value })} />
            </label>
            <p className="micro">
              {filtered.length} curated {filtered.length === 1 ? "brief" : "briefs"} · Study summaries; read the original judgments
            </p>
          </div>
          <div className="brief-grid">
            {filtered.map((b) => (
              <button key={b.id} className="brief-card" onClick={() => set({ case: b.id })}>
                <div className="brief-card-top">
                  <BookOpen size={20} />
                  <span className="micro">{UNITS.find((u) => u.id === b.unitId)?.label.toUpperCase()}</span>
                  <ArrowUpRight size={17} />
                </div>
                <h2>{b.caseName}</h2>
                <p className="mono">{b.citation}</p>
                <div className="source-badges">
                  <TreatmentPill status={b.treatmentStatus} note={b.treatmentNote} />
                  <ReviewedBadge by={b.reviewedBy} />
                </div>
                <p className="brief-summary">{b.holding}</p>
                <div className="brief-card-bottom">
                  <span>{b.court} · {b.year}</span>
                  <span>Read brief <ArrowUpRight size={12} /></span>
                </div>
              </button>
            ))}
          </div>
          {!filtered.length && (
            <div className="empty-state">
              <Search size={25} />
              <h2>No matching briefs</h2>
              <p>Try another case name or clear the unit filter.</p>
              <button className="ghost" onClick={() => set({ unit: "all", q: "" })}>Clear filters</button>
            </div>
          )}
        </>
      )}
      {search.tab === "graph" && (
        <Suspense fallback={<Loading label="Mapping citations…" />}>
          <CitationGraph nodeId={search.node || "muruatetu"} onPick={(id) => set({ node: id })} />
        </Suspense>
      )}
      {selected && <BriefDetail brief={selected} onClose={() => set({ case: "" })} />}
    </div>
  );
}
