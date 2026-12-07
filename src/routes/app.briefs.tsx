import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { BookOpen, Search, ArrowUpRight } from "lucide-react";
import { briefQuery, pageHead } from "@/lib/onus";
import { Modal, External } from "@/components/common";
export const Route = createFileRoute("/app/briefs")({
  validateSearch: (s: Record<string, unknown>) => ({
    unit: typeof s["unit"] === "string" ? s["unit"] : "all",
    q: typeof s["q"] === "string" ? s["q"] : "",
    case: typeof s["case"] === "string" ? s["case"] : "",
  }),
  head: () => pageHead("Case Briefs"),
  component: Briefs,
});
function Briefs() {
  const { data: briefs } = useSuspenseQuery(briefQuery);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const selected = briefs.find((b) => b.id === search.case);
  const filtered = briefs.filter(
    (b) =>
      (search.unit === "all" || b.unitId === search.unit) &&
      `${b.caseName} ${b.citation}`.toLowerCase().includes(search.q.toLowerCase()),
  );
  return (
    <div className="library page-content">
      <span className="eyebrow">THE CASE BEHIND THE PRINCIPLE</span>
      <h1>Case Briefs</h1>
      <p className="muted page-description">
        Leading authorities. Clear structure. A place to begin your reading.
      </p>
      <div className="library-toolbar">
        <div className="segmented">
          {[
            { id: "all", label: "All units" },
            { id: "contract", label: "Law of Contract" },
            { id: "constitutional", label: "Constitutional Law" },
          ].map((u) => (
            <button
              key={u.id}
              className={search.unit === u.id ? "selected" : ""}
              onClick={() => navigate({ search: (prev) => ({ ...prev, unit: u.id }) })}
            >
              {u.label}
            </button>
          ))}
        </div>
        <label className="search-field">
          <Search size={17} />
          <input
            aria-label="Search case briefs"
            placeholder="Find a case or citation..."
            value={search.q}
            onChange={(e) => navigate({ search: (prev) => ({ ...prev, q: e.target.value }) })}
          />
        </label>
      </div>
      <p className="micro library-count">
        {filtered.length} curated {filtered.length === 1 ? "brief" : "briefs"} · Illustrative demo
        summaries; read the original judgments
      </p>
      <div className="brief-grid">
        {filtered.map((b) => (
          <button
            key={b.id}
            className="brief-card"
            onClick={() => navigate({ search: (prev) => ({ ...prev, case: b.id }) })}
          >
            <div className="brief-card-top">
              <BookOpen size={20} />
              <span className="micro">
                {b.unitId === "contract" ? "LAW OF CONTRACT" : "CONSTITUTIONAL LAW"}
              </span>
              <ArrowUpRight size={17} />
            </div>
            <h2>{b.caseName}</h2>
            <p className="mono">{b.citation}</p>
            <p className="brief-summary">{b.holding}</p>
            <div className="brief-card-bottom">
              <span>
                {b.court} · {b.year}
              </span>
              <span>
                Read brief <ArrowUpRight size={12} />
              </span>
            </div>
          </button>
        ))}
      </div>
      {!filtered.length && (
        <div className="empty-state">
          <Search size={25} />
          <h2>No matching briefs</h2>
          <p>Try another case name or clear the unit filter.</p>
          <button
            className="ghost"
            onClick={() => navigate({ search: { unit: "all", q: "", case: "" } })}
          >
            Clear filters
          </button>
        </div>
      )}
      {selected && (
        <Modal
          title={selected.caseName}
          onClose={() => navigate({ search: (prev) => ({ ...prev, case: "" }) })}
        >
          <p className="mono muted">
            {selected.citation} · {selected.court} · {selected.year}
          </p>
          <div className="brief-detail">
            {[
              { title: "Facts", text: selected.facts },
              { title: "Procedural History", text: selected.proceduralHistory },
              { title: "Issues", text: selected.issues.join("\n") },
              { title: "Holding", text: selected.holding },
              { title: "Ratio Decidendi", text: selected.ratioDecidendi },
              { title: "Statutes & Cases Cited", text: selected.statutesAndCasesCited.join("\n") },
            ].map((s) => (
              <section key={s.title}>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </section>
            ))}
          </div>
          <External href={selected.sourceUrl}>
            Open original authority{selected.sourceUrl.includes("/search/") ? " (search)" : ""}
          </External>
          <p className="micro">Demo summary · Last checked: {selected.lastCheckedAt}</p>
          <Link
            className="ghost discuss-case"
            to="/app"
            search={{ q: `Explain ${selected.caseName} ${selected.citation}` }}
          >
            Discuss this case in Tutor
            <ArrowUpRight size={15} />
          </Link>
        </Modal>
      )}
    </div>
  );
}
