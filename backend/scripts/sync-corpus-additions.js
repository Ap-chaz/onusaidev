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
    let upsertedUnits = 0;
    for (let i = 0; i < (raw.units ?? []).length; i += 1) {
      const u = raw.units[i];
      await pool.execute(
        `INSERT INTO study_units (id, slug, name, code, level, description, topics_json, document_count, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           name = VALUES(name), code = VALUES(code), description = VALUES(description),
           topics_json = VALUES(topics_json), document_count = VALUES(document_count), sort_order = VALUES(sort_order)`,
        [
          u.id,
          u.slug,
          u.name,
          u.code,
          u.level,
          u.description,
          JSON.stringify(u.topics ?? []),
          Number(u.documentCount ?? 0),
          i + 1,
        ],
      );
      upsertedUnits += 1;
    }

    const [existingSourceRows] = await pool.query("SELECT id FROM legal_sources");
    const existingSources = new Set(existingSourceRows.map((r) => r.id));
    let insertedSources = 0;

    for (const s of raw.sources ?? []) {
      const isNew = !existingSources.has(s.id);
      if (!isNew && s.unitId !== "criminal") continue;
      const { jurisdiction, authorityWeight } = inferJurisdictionAndWeight(s);
      await pool.execute(
        `INSERT INTO legal_sources
          (id, title, short_label, unit_id, source_type, citation, court, jurisdiction, authority_weight, doc_year, paragraph_ref, excerpt, source_url, treatment_status, treatment_note, principle, ratio, section_ref, verified, review_status, last_checked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           title = VALUES(title), short_label = VALUES(short_label), citation = VALUES(citation), court = VALUES(court),
           jurisdiction = VALUES(jurisdiction), authority_weight = VALUES(authority_weight),
           doc_year = VALUES(doc_year), paragraph_ref = VALUES(paragraph_ref), excerpt = VALUES(excerpt),
           source_url = VALUES(source_url), treatment_status = VALUES(treatment_status),
           treatment_note = VALUES(treatment_note), principle = VALUES(principle),
           ratio = VALUES(ratio), section_ref = VALUES(section_ref),
           last_checked_at = VALUES(last_checked_at)`,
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
      if (isNew) insertedSources += 1;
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

    const [existingBriefRows] = await pool.query("SELECT id FROM case_briefs");
    const existingBriefs = new Set(existingBriefRows.map((r) => r.id));
    let insertedBriefs = 0;

    for (const b of raw.briefs ?? []) {
      const isNew = !existingBriefs.has(b.id);
      if (!isNew && b.unitId !== "criminal") continue;
      const { jurisdiction, authorityWeight } = inferJurisdictionAndWeight(b);
      await pool.execute(
        `INSERT INTO case_briefs
          (id, case_name, citation, court, jurisdiction, authority_weight, doc_year, unit_id, facts, procedural_history, issues_json, holding, ratio_decidendi, statutes_cited_json, source_url, treatment_status, treatment_note, last_checked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           case_name = VALUES(case_name), citation = VALUES(citation), court = VALUES(court),
           jurisdiction = VALUES(jurisdiction), authority_weight = VALUES(authority_weight),
           doc_year = VALUES(doc_year), facts = VALUES(facts), procedural_history = VALUES(procedural_history),
           issues_json = VALUES(issues_json), holding = VALUES(holding), ratio_decidendi = VALUES(ratio_decidendi),
           statutes_cited_json = VALUES(statutes_cited_json), source_url = VALUES(source_url),
           treatment_status = VALUES(treatment_status), treatment_note = VALUES(treatment_note),
           last_checked_at = VALUES(last_checked_at)`,
        [
          b.id,
          b.caseName,
          b.citation,
          b.court,
          jurisdiction,
          authorityWeight,
          Number(b.year ?? 2000),
          b.unitId,
          b.facts,
          b.proceduralHistory,
          JSON.stringify(b.issues ?? []),
          b.holding,
          b.ratioDecidendi,
          JSON.stringify(b.statutesAndCasesCited ?? []),
          b.sourceUrl,
          b.treatmentStatus ?? "good_law",
          b.treatmentNote ?? null,
          b.lastCheckedAt ?? raw.checked,
        ],
      );
      if (isNew) insertedBriefs += 1;
    }

    console.log(
      `[sync-corpus-additions] upserted ${upsertedUnits} unit(s), inserted ${insertedSources} new source(s), ${insertedTopics} new topic(s), ${insertedBriefs} new brief(s)`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[sync-corpus-additions] failed:", err);
  process.exit(1);
});
