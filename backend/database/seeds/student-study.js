import "dotenv/config";

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createPool } from "../../src/config/database.js";
import { loadEnv } from "../../src/config/env.js";

/**
 * Development seed for Phase 5B Student Study reference curriculum (units, sources,
 * case briefs, lecturer endorsements, citation graph, topics, quizzes, past papers)
 * plus a joinable sample Study Group (invite code: ONUS-L3X9).
 *
 *   npm run db:seed:study
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const corpusPath = path.join(__dirname, "data", "study-corpus.json");

const INITIAL_ENDORSEMENTS = ["muruatetu", "giella", "mrao", "pipeplastic"];
const REVIEWER_LABEL = "Advocate Otieno (Lecturer, University of Nairobi)";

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
    for (let i = 0; i < raw.units.length; i += 1) {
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
    }

    if (raw.units.length > 0) {
      const keepIds = raw.units.map((u) => u.id);
      const placeholders = keepIds.map(() => "?").join(", ");
      await pool.execute(`DELETE FROM study_units WHERE id NOT IN (${placeholders})`, keepIds);
    }

    for (const s of raw.sources) {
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
           ratio = VALUES(ratio), section_ref = VALUES(section_ref), review_status = VALUES(review_status),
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
    }

    for (const b of raw.briefs) {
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
    }

    for (const briefId of INITIAL_ENDORSEMENTS) {
      await pool.execute(
        `INSERT IGNORE INTO brief_endorsements (brief_id, reviewer_label) VALUES (?, ?)`,
        [briefId, REVIEWER_LABEL],
      );
    }

    for (const n of raw.graphNodes) {
      await pool.execute(
        `INSERT INTO citation_graph_nodes (id, label, citation, court, doc_year, treatment_status, summary, brief_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE label = VALUES(label), summary = VALUES(summary)`,
        [
          n.id,
          n.label,
          n.citation,
          n.court ?? null,
          n.year ?? null,
          n.treatmentStatus ?? null,
          n.summary,
          n.briefId ?? null,
        ],
      );
    }

    for (const e of raw.graphEdges) {
      await pool.execute(
        `INSERT IGNORE INTO citation_graph_edges (id, from_node_id, to_node_id, relation)
         VALUES (?, ?, ?, ?)`,
        [randomUUID(), e.from, e.to, e.relation],
      );
    }

    for (const t of raw.topics) {
      await pool.execute(
        `INSERT INTO study_topics (id, title, unit_id, source_ids_json, issue, rule_text, application_text, bench_json, counter_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           title = VALUES(title), source_ids_json = VALUES(source_ids_json), issue = VALUES(issue),
           rule_text = VALUES(rule_text), application_text = VALUES(application_text),
           bench_json = VALUES(bench_json), counter_json = VALUES(counter_json)`,
        [
          t.id,
          t.title,
          t.unitId,
          JSON.stringify(t.sourceIds ?? []),
          t.issue,
          t.rule,
          t.application,
          JSON.stringify(t.bench ?? []),
          JSON.stringify(t.counter ?? []),
        ],
      );
    }

    for (let i = 0; i < raw.quizQuestions.length; i += 1) {
      const q = raw.quizQuestions[i];
      await pool.execute(
        `INSERT INTO quiz_questions
          (id, unit_id, topic, q_type, source_id, prompt, options_json, correct_option, key_points_json, explanation, expected_answer, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE prompt = VALUES(prompt), explanation = VALUES(explanation)`,
        [
          q.id,
          q.unitId,
          q.topic,
          q.type,
          q.sourceId,
          q.prompt,
          q.options ? JSON.stringify(q.options) : null,
          q.key?.correct ?? null,
          q.key?.keyPoints ? JSON.stringify(q.key.keyPoints) : null,
          q.key?.explanation ?? "",
          q.key?.expected ?? "",
          i + 1,
        ],
      );
    }

    for (const p of raw.pastPapers) {
      await pool.execute(
        `INSERT INTO past_papers
          (id, title, institution, exam_year, unit_id, level, marks, question_text, authorities_json, outline_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE question_text = VALUES(question_text)`,
        [
          p.id,
          p.title,
          p.institution,
          Number(p.year),
          p.unitId,
          p.level,
          Number(p.marks),
          p.question,
          JSON.stringify(p.key?.authorities ?? []),
          JSON.stringify(p.key?.outline ?? []),
        ],
      );
    }

    if (raw.units.length > 0) {
      const keepIds = raw.units.map((u) => u.id);
      const placeholders = keepIds.map(() => "?").join(", ");
      await pool.execute(`DELETE FROM quiz_questions WHERE unit_id NOT IN (${placeholders})`, keepIds);
      await pool.execute(`DELETE FROM past_papers WHERE unit_id NOT IN (${placeholders})`, keepIds);
    }

    const joinableGroupId = "33333333-3333-4333-8333-333333333301";
    await pool.execute(
      `INSERT IGNORE INTO study_groups (id, name, unit_id, invite_code, owner_id)
       VALUES (?, 'KSL ATP Litigation Squad', 'civil-litigation', 'ONUS-L3X9', NULL)`,
      [joinableGroupId],
    );
    await pool.execute(
      `INSERT IGNORE INTO study_group_readings (id, group_id, title)
       VALUES ('33333333-3333-4333-8333-333333333311', ?, 'Giella and Mrao: injunction principles'),
              ('33333333-3333-4333-8333-333333333312', ?, 'Order 40 Civil Procedure Rules')`,
      [joinableGroupId, joinableGroupId],
    );

    console.log(
      `Seeded ${raw.units.length} units, ${raw.sources.length} sources, ${raw.briefs.length} briefs, ${raw.quizQuestions.length} quizzes, ${raw.pastPapers.length} past papers, and sample study group ONUS-L3X9.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
