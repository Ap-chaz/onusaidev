import { useSuspenseQuery } from "@tanstack/react-query";
import { queryOptions } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { api } from "@/services/api";
import type { CitationGraphLink, CitationGraphNode, GraphRelation } from "@/types/api";
import { TreatmentPill } from "../tutor/source-card";

const REL: Record<GraphRelation, string> = {
  followed: "Followed",
  distinguished: "Distinguished",
  overruled: "Narrowed / Overruled",
  relied_on: "Relied on",
};
export const graphQuery = (id: string) => queryOptions({ queryKey: ["graph", id], queryFn: () => api.getCitationGraph(id) });

function NodeButton({ node, relation, onPick, side }: { node: CitationGraphNode; relation?: GraphRelation; onPick: (id: string) => void; side: "left" | "right" }) {
  return (
    <button className={`graph-node ${side}`} onClick={() => onPick(node.id)} title="Focus this authority">
      {relation && <span className={`graph-rel rel-${relation}`}>{REL[relation]}</span>}
      <strong>{node.label}</strong>
      <span className="mono">{node.citation}</span>
    </button>
  );
}
export function CitationGraph({ nodeId, onPick }: { nodeId: string; onPick: (id: string) => void }) {
  const { data } = useSuspenseQuery(graphQuery(nodeId));
  const col = (links: CitationGraphLink[], side: "left" | "right", empty: string) =>
    links.length ? links.map((l) => <NodeButton key={l.node.id} node={l.node} relation={l.relation} onPick={onPick} side={side} />) : <p className="micro graph-empty">{empty}</p>;
  const c = data.center;
  return (
    <div className="citation-graph">
      <label className="graph-select">
        <span className="micro">FOCUS AUTHORITY</span>
        <select value={nodeId} onChange={(e) => onPick(e.target.value)}>
          {data.allNodes.map((n) => (
            <option key={n.id} value={n.id}>
              {n.label}
            </option>
          ))}
        </select>
      </label>
      <div className="graph-grid" role="group" aria-label="Citation graph">
        <div className="graph-col">
          <p className="micro">AUTHORITIES RELIED UPON</p>
          {col(data.authorities, "left", "No upstream authorities recorded in the demo corpus.")}
        </div>
        <div className="graph-col center">
          <p className="micro">FOCUS</p>
          <div className="graph-focus">
            <TreatmentPill status={c.treatmentStatus} />
            <h2>{c.label}</h2>
            <span className="mono">{c.citation}</span>
            {(c.court || c.year) && <span className="micro">{[c.court, c.year].filter(Boolean).join(" · ")}</span>}
          </div>
        </div>
        <div className="graph-col">
          <p className="micro">CITED BY / FOLLOWED / DISTINGUISHED</p>
          {col(data.citedBy, "right", "No later citing cases recorded in the demo corpus.")}
        </div>
      </div>
      <div className="graph-summary">
        <h3>{c.label}</h3>
        <p>{c.summary}</p>
        <p className="micro">Demo graph: relationships are illustrative; check a citator before relying on treatment.</p>
        <div className="answer-actions">
          {c.briefId && (
            <Link className="ghost" to="/app/briefs" search={{ tab: "briefs", unit: "all", q: "", case: c.briefId, node: "" }}>
              Open full brief
            </Link>
          )}
          <Link className="ghost" to="/app" search={{ q: `Explain ${c.label}` }}>
            Ask Onus to explain
          </Link>
        </div>
      </div>
    </div>
  );
}
