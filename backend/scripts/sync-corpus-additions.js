import "dotenv/config";

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createPool } from "../src/config/database.js";
import { loadEnv } from "../src/config/env.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const corpusPath = path.join(__dirname, "..", "database", "seeds", "data", "study-corpus.json");

function inferJurisdictionAndWeight(item) {
  if (item.jurisdiction && item.authorityWeight) {
    return { jurisdiction: item.jurisdiction, authorityWeight: item.authorityWeight };
  }
  const url = String(item.sourceUrl ?? "").toLowerCase();
  if (item.type === "theory") {
    return {
      jurisdiction: item.jurisdiction ?? "COMPARATIVE",
      authorityWeight: item.authorityWeight ?? "doctrinal_theory",
    };
  }
  if (url.includes("bailii.org") || url.includes("legislation.gov.uk")) {
    return {
      jurisdiction: item.jurisdiction ?? "UK",
      authorityWeight: item.authorityWeight ?? "received_common_law",
    };
  }
  if (url.includes("austlii.edu.au")) {
    return {
      jurisdiction: item.jurisdiction ?? "AU",
      authorityWeight: item.authorityWeight ?? "persuasive_comparative",
    };
  }
  return {
    jurisdiction: item.jurisdiction ?? "KE",
    authorityWeight: item.authorityWeight ?? "binding_kenya",
  };
}

async function main() {
  const raw = JSON.parse(fs.readFileSync(corpusPath, "utf8"));
  const config = loadEnv();
  const pool = createPool(config, { connectionLimit: 1 });

  try {
    const [existingSourceRows] = await pool.query("SELECT id FROM legal_sources");
    const existingSources = new Set(existingSourceRows.map((r) => r.id));
    let insertedSources = 0;

    for (const s of raw.sources ?? []) {
      if (existingSources.has(s.id)) continue;
      const { jurisdiction, authorityWeight } = inferJurisdictionAndWeight(s);
      await pool.execute(
        `INSERT IGNORE INTO legal_sources
          (id, title, short_label, unit_id, source_type, citation, court, jurisdiction, authority_weight, doc_year, paragraph_ref, excerpt, source_url, treatment_status, treatment_note, principle, ratio, section_ref, verified, review_status, last_checked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          s.id,
          s.title,
          s.shortLabel,
          s.unitId ?? "contract",
          s.type,
          s.citation ?? null,
          s.court ?? null,
          jurisdiction,
          authorityWeight,
          Number(s.year ?? 2010),
          s.paragraphRef ?? "",
          s.excerpt,
          s.sourceUrl,
          s.treatmentStatus ?? "good_law",
          s.treatmentNote ?? null,
          s.principle ?? null,
          s.ratio ?? null,
          s.section ?? null,
          s.verified ? 1 : 0,
          s.reviewStatus ?? "verified",
          s.lastCheckedAt ?? raw.checked,
        ],
      );
      insertedSources += 1;
    }

    const [existingTopicRows] = await pool.query("SELECT id FROM study_topics");
    const existingTopics = new Set(existingTopicRows.map((r) => r.id));
    let insertedTopics = 0;

    for (const t of raw.topics ?? []) {
      if (existingTopics.has(t.id)) continue;
      await pool.execute(
        `INSERT IGNORE INTO study_topics (id, title, unit_id, source_ids_json, issue, rule_text, application_text, bench_json, counter_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          t.id,
          t.title,
          t.unitId,
          JSON.stringify(t.sourceIds ?? []),
          t.issue ?? "",
          t.rule ?? "",
          t.application ?? "",
          JSON.stringify(t.bench ?? []),
          JSON.stringify(t.counter ?? []),
        ],
      );
      insertedTopics += 1;
    }

    console.log(
      `[sync-corpus-additions] inserted ${insertedSources} new source(s), ${insertedTopics} new topic(s)`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[sync-corpus-additions] failed:", err);
  process.exit(1);
});
