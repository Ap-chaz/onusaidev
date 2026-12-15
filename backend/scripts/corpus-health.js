import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createPool } from "../src/config/database.js";
import { loadEnv } from "../src/config/env.js";
import { createStudyRepository } from "../src/repositories/study.repository.js";
import { createLogger } from "../src/utils/logger.js";

const STALE_DAYS = 180;
const DAY_MS = 86_400_000;

/**
 * Read-only corpus health report. Never writes to the database.
 *
 * @param {{
 *   studyRepo: any,
 *   model: string,
 *   today?: string
 * }} opts
 */
export async function runCorpusHealth({ studyRepo, model, today = new Date().toISOString().slice(0, 10) }) {
  const [sources, briefs, topics, quizQuestions, hashes] = await Promise.all([
    studyRepo.listSources(),
    studyRepo.listBriefs(),
    studyRepo.listTopics(),
    studyRepo.listQuizQuestions("all"),
    studyRepo.listEmbeddingHashes({ model }),
  ]);

  const sourceIds = new Set(sources.map((s) => s.id));

  const emptyText = sources
    .filter((s) => !String(s.excerpt ?? "").trim() || !String(s.ratio ?? "").trim())
    .map((s) => s.id);

  const byCitation = new Map();
  for (const s of sources) {
    const raw = String(s.citation ?? "").trim();
    if (!raw) continue;
    const entry = byCitation.get(raw.toLowerCase()) ?? { citation: raw, ids: [] };
    entry.ids.push(s.id);
    byCitation.set(raw.toLowerCase(), entry);
  }
  const duplicateCitations = [...byCitation.values()].filter((entry) => entry.ids.length > 1);

  const noUnit = sources.filter((s) => !String(s.unitId ?? "").trim()).map((s) => s.id);

  const briefsWithMissingSource = [];
  for (const b of briefs) {
    const cited = Array.isArray(b.citedAuthorities) ? b.citedAuthorities : [];
    const missing = cited.filter((id) => !sourceIds.has(id));
    if (missing.length) briefsWithMissingSource.push({ briefId: b.id, missing });
  }

  const quizzesMissingSource = quizQuestions
    .filter((q) => !q.sourceId || !sourceIds.has(q.sourceId))
    .map((q) => q.id);

  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const staleSources = sources
    .filter((s) => {
      const t = Date.parse(`${s.lastCheckedAt}T00:00:00Z`);
      return Number.isNaN(t) || todayMs - t > STALE_DAYS * DAY_MS;
    })
    .map((s) => s.id);

  const missingEmbeddings = [];
  for (const [kind, rows] of [
    ["source", sources],
    ["brief", briefs],
    ["topic", topics],
  ]) {
    for (const row of rows) {
      if (!hashes.has(`${kind}:${row.id}`)) missingEmbeddings.push(`${kind}:${row.id}`);
    }
  }

  const blocking = [
    ...emptyText.map((id) => `source ${id}: empty excerpt or ratio`),
    ...quizzesMissingSource.map((id) => `quiz question ${id}: source_id is missing`),
  ];

  return {
    model,
    today,
    totalSources: sources.length,
    totalBriefs: briefs.length,
    totalTopics: topics.length,
    totalQuizQuestions: quizQuestions.length,
    emptyText,
    duplicateCitations,
    noUnit,
    briefsWithMissingSource,
    quizzesMissingSource,
    staleSources,
    missingEmbeddings,
    blocking,
  };
}

/** @param {Awaited<ReturnType<typeof runCorpusHealth>>} report */
export function formatCorpusHealth(report) {
  const lines = [
    `Corpus health (model ${report.model}, checked ${report.today})`,
    `Sources: ${report.totalSources} · Briefs: ${report.totalBriefs} · Topics: ${report.totalTopics} · Quiz questions: ${report.totalQuizQuestions}`,
    `Empty excerpt or ratio: ${report.emptyText.length}${report.emptyText.length ? ` (${report.emptyText.slice(0, 10).join(", ")})` : ""}`,
    `Duplicate citations: ${report.duplicateCitations.length}`,
    `Sources with no unit: ${report.noUnit.length}`,
    `Briefs citing a missing source: ${report.briefsWithMissingSource.length}`,
    `Quiz questions with a missing source: ${report.quizzesMissingSource.length}${report.quizzesMissingSource.length ? ` (${report.quizzesMissingSource.slice(0, 10).join(", ")})` : ""}`,
    `Sources not checked in over ${STALE_DAYS} days: ${report.staleSources.length}`,
    `Rows missing an embedding: ${report.missingEmbeddings.length}`,
    report.blocking.length
      ? `BLOCKING: ${report.blocking.length} problem(s)`
      : "OK: no blocking problems",
  ];
  return lines.join("\n");
}

async function main() {
  const config = loadEnv();
  const logger = createLogger(config);
  const pool = createPool(config);
  try {
    const studyRepo = createStudyRepository(pool);
    const model = config.embeddingModel ?? "gemini-embedding-001";
    const report = await runCorpusHealth({ studyRepo, model });
    console.log(formatCorpusHealth(report));
    if (report.blocking.length > 0) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

const thisFile = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === thisFile) {
  main().catch((err) => {
    console.error(err.message ?? err);
    process.exitCode = 1;
  });
}
