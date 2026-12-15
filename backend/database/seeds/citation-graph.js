import "dotenv/config";

import { randomUUID } from "node:crypto";

import { createPool } from "../../src/config/database.js";
import { loadEnv } from "../../src/config/env.js";
import { buildCitationGraph } from "../../src/services/citation-graph-builder.js";

/**
 * Idempotently grows citation_graph_nodes/edges from case_briefs.statutes_cited_json.
 * Never overwrites hand-curated nodes or edges. Runs on deploy after the library seed.
 */
function parse(v) {
  if (Array.isArray(v)) return v;
  try {
    return JSON.parse(v ?? "[]");
  } catch {
    return [];
  }
}

async function main() {
  const pool = createPool(loadEnv(), { connectionLimit: 1 });
  try {
    const [briefRows] = await pool.execute(
      `SELECT id, case_name, citation, court, doc_year, treatment_status, holding, statutes_cited_json FROM case_briefs`,
    );
    const [existing] = await pool.execute(`SELECT id, label, citation FROM citation_graph_nodes`);
    const { nodes, edges } = buildCitationGraph({
      briefs: briefRows.map((r) => ({
        id: r.id,
        caseName: r.case_name,
        citation: r.citation,
        court: r.court,
        year: r.doc_year ?? undefined,
        treatmentStatus: r.treatment_status,
        holding: r.holding,
        statutesAndCasesCited: parse(r.statutes_cited_json),
      })),
      existingNodes: existing,
    });
    for (const n of nodes) {
      await pool.execute(
        `INSERT IGNORE INTO citation_graph_nodes (id, label, citation, court, doc_year, treatment_status, summary, brief_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [n.id, n.label, n.citation, n.court, n.year, n.treatmentStatus, n.summary, n.briefId],
      );
    }
    let added = 0;
    for (const e of edges) {
      const [res] = await pool.execute(
        `INSERT IGNORE INTO citation_graph_edges (id, from_node_id, to_node_id, relation) VALUES (?, ?, ?, ?)`,
        [randomUUID(), e.from, e.to, e.relation],
      );
      added += res.affectedRows;
    }
    console.log(
      `Citation graph: ${nodes.length} nodes considered, ${added} new edges (${edges.length} derived).`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
