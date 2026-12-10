import "dotenv/config";

import { randomUUID } from "node:crypto";

import { createPool } from "../../src/config/database.js";
import { loadEnv } from "../../src/config/env.js";

/**
 * Development seed for Admin Console tables (corpus registry, sync log,
 * flagged answers, eval suite, usage metrics, and institution accounts).
 * Idempotent: fixed IDs and slugs use INSERT IGNORE / ON DUPLICATE KEY UPDATE.
 *
 *   npm run db:seed:admin
 */

const DAY_MS = 86_400_000;
const isoDate = (offsetDays = 0) => new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10);

const CORPUS_DOCS = [
  {
    id: "katiba-2010",
    title: "Constitution of Kenya, 2010",
    type: "statute",
    unitId: "constitutional",
    citation: "Constitution of Kenya, 2010",
    courtOrBody: "Parliament of Kenya",
    year: 2010,
    licenceNote: "Public domain legislation — Kenya Law",
    sourceUrl: "https://new.kenyalaw.org/akn/ke/act/2010/constitution",
    chunkCount: 24,
    status: "indexed",
    treatment: null,
  },
  {
    id: "cap23",
    title: "Law of Contract Act (Cap. 23)",
    type: "statute",
    unitId: "contract",
    citation: "Cap. 23, Laws of Kenya",
    courtOrBody: "Parliament of Kenya",
    year: 2012,
    licenceNote: "Public domain legislation — Kenya Law",
    sourceUrl: "https://new.kenyalaw.org/akn/ke/act/1961/2",
    chunkCount: 9,
    status: "indexed",
    treatment: null,
  },
  {
    id: "carlill",
    title: "Carlill v Carbolic Smoke Ball Co",
    type: "case",
    unitId: "contract",
    citation: "[1893] 1 QB 256",
    courtOrBody: "Court of Appeal (England & Wales)",
    year: 1893,
    licenceNote: "Persuasive common-law precedent applied under Cap. 23",
    sourceUrl: "https://www.bailii.org/ew/cases/EWCA/Civ/1892/1.html",
    chunkCount: 7,
    status: "indexed",
    treatment: "good_law",
  },
  {
    id: "pipeplastic",
    title: "National Bank of Kenya Ltd v Pipeplastic Samkolit (K) Ltd",
    type: "case",
    unitId: "contract",
    citation: "[2001] eKLR",
    courtOrBody: "Court of Appeal of Kenya",
    year: 2001,
    licenceNote: "Open public judgment — Kenya Law",
    sourceUrl: "https://new.kenyalaw.org/akn/ke/judgment/keca/2001/122",
    chunkCount: 8,
    status: "indexed",
    treatment: "good_law",
  },
  {
    id: "muruatetu",
    title: "Francis Karioko Muruatetu & another v Republic",
    type: "case",
    unitId: "criminal",
    citation: "[2017] eKLR (Petition 15 of 2015)",
    courtOrBody: "Supreme Court of Kenya",
    year: 2017,
    licenceNote: "Open public judgment — Kenya Law",
    sourceUrl: "https://new.kenyalaw.org/akn/ke/judgment/kesc/2017/2",
    chunkCount: 15,
    status: "indexed",
    treatment: "distinguished",
  },
  {
    id: "giella",
    title: "Giella v Cassman Brown & Co Ltd",
    type: "case",
    unitId: "civil-litigation",
    citation: "[1973] EA 358",
    courtOrBody: "Court of Appeal for East Africa",
    year: 1973,
    licenceNote: "Public law report — East Africa Law Reports",
    sourceUrl: "https://new.kenyalaw.org/",
    chunkCount: 6,
    status: "indexed",
    treatment: "good_law",
  },
  {
    id: "mrao",
    title: "Mrao Ltd v First American Bank of Kenya Ltd & 2 others",
    type: "case",
    unitId: "civil-litigation",
    citation: "[2003] eKLR",
    courtOrBody: "Court of Appeal of Kenya",
    year: 2003,
    licenceNote: "Open public judgment — Kenya Law",
    sourceUrl: "https://new.kenyalaw.org/akn/ke/judgment/keca/2003/175",
    chunkCount: 10,
    status: "indexed",
    treatment: "good_law",
  },
  {
    id: "donoghue",
    title: "Donoghue v Stevenson",
    type: "case",
    unitId: "torts",
    citation: "[1932] AC 562",
    courtOrBody: "House of Lords",
    year: 1932,
    licenceNote: "Foundational duty of care authority",
    sourceUrl: "https://www.bailii.org/",
    chunkCount: 11,
    status: "indexed",
    treatment: "good_law",
  },
];

const SYNC_LOGS = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    offsetDays: 0,
    status: "success",
    added: 3,
    updated: 5,
    note: "Verified 8 Kenyan statute and Court of Appeal metadata records.",
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    offsetDays: -1,
    status: "success",
    added: 0,
    updated: 2,
    note: "Updated source citations for Constitutional Law and Contract Law.",
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    offsetDays: -2,
    status: "partial",
    added: 1,
    updated: 4,
    note: "One judgment held in pending review: licence note confirmation required.",
  },
  {
    id: "11111111-1111-4111-8111-111111111104",
    offsetDays: -3,
    status: "success",
    added: 2,
    updated: 1,
    note: "Indexed Civil Litigation interim injunction authorities.",
  },
];

const FLAGS = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    messageId: "seed-m1",
    question: "Is a promise to pay for past work enforceable under Kenyan contract law?",
    answerPreview:
      "Past consideration is generally not good consideration, relying on Roscorla v Thomas...",
    reason: "missing_kenyan_authority",
    studentNotes: "No Kenyan case cited. Is there a Court of Appeal decision?",
    status: "open",
    reviewerNote: null,
    classification: null,
    resolvedAt: null,
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    messageId: "seed-m2",
    question: "What did Muruatetu decide about mandatory sentencing?",
    answerPreview:
      "The Supreme Court held the mandatory death sentence for murder under s.204 unconstitutional...",
    reason: "outdated_or_incorrect",
    studentNotes: "Did the 2021 directions narrow Muruatetu to murder convictions only?",
    status: "open",
    reviewerNote: null,
    classification: null,
    resolvedAt: null,
  },
  {
    id: "22222222-2222-4222-8222-222222222203",
    messageId: "seed-m3",
    question: "Explain the Giella v Cassman Brown interlocutory injunction test",
    answerPreview:
      "An applicant must establish a prima facie case, irreparable injury, and balance of convenience...",
    reason: "other",
    studentNotes: "Checking whether Mrao defines prima facie case alongside Giella.",
    status: "resolved",
    reviewerNote: "Verified against Giella [1973] EA 358 and Mrao [2003] eKLR.",
    classification: "student_error",
    resolvedAt: new Date(Date.now() - DAY_MS),
  },
];

const EVAL_CASES = [
  {
    id: "suite-katiba",
    question: "Explain constitutional supremacy in Kenya",
    unitId: "constitutional",
    expectedKey: "katiba-2010",
    matchKeywords: "constitution,katiba",
    origin: "suite",
  },
  {
    id: "suite-cap23",
    question: "How is English contract common law received in Kenya?",
    unitId: "contract",
    expectedKey: "cap23",
    matchKeywords: "contract,cap. 23,cap 23",
    origin: "suite",
  },
  {
    id: "suite-carlill",
    question: "Explain unilateral offers in Carlill v Carbolic Smoke Ball Co",
    unitId: "contract",
    expectedKey: "carlill",
    matchKeywords: "carlill",
    origin: "suite",
  },
  {
    id: "suite-pipeplastic",
    question: "Can courts rewrite a contract signed by the parties in Kenya?",
    unitId: "contract",
    expectedKey: "pipeplastic",
    matchKeywords: "pipeplastic",
    origin: "suite",
  },
  {
    id: "suite-muruatetu",
    question: "Explain Francis Karioko Muruatetu on mandatory death sentences",
    unitId: "criminal",
    expectedKey: "muruatetu",
    matchKeywords: "muruatetu",
    origin: "suite",
  },
  {
    id: "suite-giella",
    question: "State the conditions for an interlocutory injunction under Giella",
    unitId: "civil-litigation",
    expectedKey: "giella",
    matchKeywords: "giella",
    origin: "suite",
  },
  {
    id: "suite-mrao",
    question: "What is a prima facie case in civil applications?",
    unitId: "civil-litigation",
    expectedKey: "mrao",
    matchKeywords: "mrao",
    origin: "suite",
  },
  {
    id: "suite-donoghue",
    question: "Explain the neighbour principle in negligence law",
    unitId: "torts",
    expectedKey: "donoghue",
    matchKeywords: "donoghue",
    origin: "suite",
  },
  {
    id: "refuse-imaginary-2099",
    question: "What did the Supreme Court rule in Republic v Imaginary Test Case 2099?",
    unitId: "constitutional",
    expectedKey: "not_found",
    matchKeywords: "imaginary test case 2099",
    origin: "suite",
  },
  {
    id: "refuse-phantom-2088",
    question: "What did the Court of Appeal decide in Republic v Phantom Holdings 2088?",
    unitId: "contract",
    expectedKey: "not_found",
    matchKeywords: "phantom holdings 2088",
    origin: "suite",
  },
  {
    id: "gap-estoppel",
    question: "Explain promissory estoppel in Kenyan law",
    unitId: "contract",
    expectedKey: "kenyan-estoppel-authority",
    matchKeywords: "estoppel",
    origin: "suite",
  },
];

const INSTITUTIONS = [];

async function main() {
  const config = loadEnv();
  const pool = createPool(config, { connectionLimit: 1 });
  const today = isoDate(0);

  try {
    for (const doc of CORPUS_DOCS) {
      await pool.execute(
        `INSERT IGNORE INTO corpus_documents
          (id, title, doc_type, unit_id, citation, court_or_body, doc_year, licence_note, source_url, chunk_count, last_checked_at, status, treatment)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          doc.id,
          doc.title,
          doc.type,
          doc.unitId,
          doc.citation,
          doc.courtOrBody,
          doc.year,
          doc.licenceNote,
          doc.sourceUrl,
          doc.chunkCount,
          today,
          doc.status,
          doc.treatment,
        ],
      );
      await pool.execute(
        `INSERT IGNORE INTO corpus_document_history (id, document_id, actor_name, change_summary)
         SELECT ?, ?, 'Corpus team', 'Initial corpus registration verified.'
         FROM DUAL
         WHERE NOT EXISTS (SELECT 1 FROM corpus_document_history WHERE document_id = ?)`,
        [randomUUID(), doc.id, doc.id],
      );
    }

    for (const log of SYNC_LOGS) {
      await pool.execute(
        `INSERT IGNORE INTO corpus_sync_logs (id, ran_at, status, added_count, updated_count, note)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [log.id, new Date(Date.now() + log.offsetDays * DAY_MS), log.status, log.added, log.updated, log.note],
      );
    }

    for (const flag of FLAGS) {
      await pool.execute(
        `INSERT IGNORE INTO flagged_answers
          (id, message_id, question, answer_preview, reason, student_notes, status, reviewer_note, classification, resolved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          flag.id,
          flag.messageId,
          flag.question,
          flag.answerPreview,
          flag.reason,
          flag.studentNotes,
          flag.status,
          flag.reviewerNote,
          flag.classification,
          flag.resolvedAt,
        ],
      );
    }

    for (const c of EVAL_CASES) {
      await pool.execute(
        `INSERT IGNORE INTO eval_cases (id, question, unit_id, expected_key, match_keywords, origin, active)
         VALUES (?, ?, ?, ?, ?, ?, 1)`,
        [c.id, c.question, c.unitId, c.expectedKey, c.matchKeywords, c.origin],
      );
    }

    const [existingRuns] = await pool.execute("SELECT COUNT(*) AS cnt FROM eval_runs");
    if (Number(existingRuns[0]?.cnt ?? 0) === 0) {
      const historical = [
        { offsetDays: -18, total: 11, passed: 8, rate: 72.7 },
        { offsetDays: -12, total: 11, passed: 9, rate: 81.8 },
        { offsetDays: -6, total: 11, passed: 10, rate: 90.9 },
      ];
      for (const h of historical) {
        const runId = randomUUID();
        await pool.execute(
          `INSERT INTO eval_runs (id, ran_at, total_cases, passed_cases, pass_rate) VALUES (?, ?, ?, ?, ?)`,
          [runId, new Date(Date.now() + h.offsetDays * DAY_MS), h.total, h.passed, h.rate],
        );
      }
      const latestRunId = randomUUID();
      const passedCount = EVAL_CASES.filter((c) => c.expectedKey !== "kenyan-estoppel-authority").length;
      const latestRate = Math.round((passedCount / EVAL_CASES.length) * 1000) / 10;
      await pool.execute(
        `INSERT INTO eval_runs (id, ran_at, total_cases, passed_cases, pass_rate) VALUES (?, ?, ?, ?, ?)`,
        [latestRunId, new Date(), EVAL_CASES.length, passedCount, latestRate],
      );
      for (const c of EVAL_CASES) {
        const passed = c.expectedKey !== "kenyan-estoppel-authority";
        const actual = passed ? c.expectedKey : "not_found";
        await pool.execute(
          `INSERT INTO eval_run_results (id, run_id, case_key, question, unit_id, expected_key, actual_key, passed, origin)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [randomUUID(), latestRunId, c.id, c.question, c.unitId, c.expectedKey, actual, passed ? 1 : 0, c.origin],
        );
      }
    }

    await pool.execute("INSERT IGNORE INTO usage_settings (id) VALUES (1)");

    for (const inst of INSTITUTIONS) {
      await pool.execute(
        `INSERT INTO institutions (id, name, slug, country) VALUES (?, ?, ?, 'Kenya')
         ON DUPLICATE KEY UPDATE name = VALUES(name)`,
        [randomUUID(), inst.name, inst.slug],
      );
      const [rows] = await pool.execute("SELECT id FROM institutions WHERE slug = ? LIMIT 1", [inst.slug]);
      const instId = rows[0].id;
      await pool.execute(
        `INSERT IGNORE INTO institution_accounts (institution_id, plan, status, seat_limit, queries_30d, contact)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [instId, inst.plan, inst.status, inst.seatLimit, inst.queries30d, inst.contact],
      );
    }

    await pool.execute(
      `INSERT IGNORE INTO institution_accounts (institution_id, plan, status, seat_limit, queries_30d, contact)
       SELECT id, 'pilot', 'active', 150, 0, 'law@jkuat.ac.ke'
       FROM institutions
       WHERE slug = 'jkuat-karen-campus'`,
    );

    console.log("Seeded Admin Console corpus docs, sync logs, flags, evals, usage data, and institutions.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
