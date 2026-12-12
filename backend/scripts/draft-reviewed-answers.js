import "dotenv/config";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadEnv } from "../src/config/env.js";
import { createPool } from "../src/config/database.js";
import { createAiProvider } from "../src/integrations/ai-provider.js";
import { createLogger } from "../src/utils/logger.js";
import { createRepositories } from "../src/repositories/index.js";
import { hashQuestionText } from "../src/repositories/ai.repository.js";
import { createAiService } from "../src/services/ai.service.js";

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

/**
 * Run batch drafting over a list of question-bank items.
 * Resumable: skips any question that already has a row in `reviewed_answers` (and never overwrites `approved`).
 *
 * @param {{
 *   questions: Array<{ id: string, title?: string, unitId: string, question: string }>,
 *   aiRepo: any,
 *   aiService: ReturnType<typeof createAiService>,
 *   unit?: string | null,
 *   limit?: number | null,
 *   delayMs?: number,
 *   log?: (msg: string) => void
 * }} opts
 */
export async function runDraftBatch({
  questions,
  aiRepo,
  aiService,
  unit = null,
  limit = null,
  delayMs = 0,
  log = console.log,
}) {
  let filtered = unit && unit !== "all" ? questions.filter((q) => q.unitId === unit) : [...questions];
  if (limit && Number.isFinite(limit) && limit > 0) {
    filtered = filtered.slice(0, limit);
  }

  const counts = { draft: 0, held: 0, skipped: 0, failed: 0 };
  /** @type {Map<string, number>} */
  const gapCounts = new Map();
  /** @type {Array<{ id: string, title: string, unitId: string, status: string, reasoningCheck: string, gaps: string[], modelUsed: string }>} */
  const results = [];

  for (let i = 0; i < filtered.length; i += 1) {
    const q = filtered[i];
    const existing = await aiRepo.findReviewedAnswerByQuestionId(q.id);
    if (existing) {
      counts.skipped += 1;
      results.push({
        id: q.id,
        title: q.title ?? q.id,
        unitId: q.unitId,
        status: `skipped (${existing.status})`,
        reasoningCheck: existing.reasoningCheck,
        gaps: existing.gaps ?? [],
        modelUsed: existing.modelUsed,
      });
      continue;
    }

    try {
      const drafted = await aiService.generateDraftForQuestion({
        questionId: q.id,
        questionText: q.question,
        unitId: q.unitId,
        mode: "exam_answer",
      });

      const saved = await aiRepo.upsertReviewedAnswerDraft({
        questionId: q.id,
        questionHash: hashQuestionText(q.question),
        questionText: q.question,
        unitId: q.unitId,
        mode: "exam_answer",
        status: drafted.status,
        answerMarkdown: drafted.answerMarkdown,
        sources: drafted.sources,
        reasoningCheck: drafted.reasoningCheck,
        gaps: drafted.gaps,
        modelUsed: drafted.modelUsed,
      });

      if (saved.status === "draft") counts.draft += 1;
      else counts.held += 1;

      for (const g of saved.gaps ?? []) {
        gapCounts.set(g, (gapCounts.get(g) ?? 0) + 1);
      }

      results.push({
        id: q.id,
        title: q.title ?? q.id,
        unitId: q.unitId,
        status: saved.status,
        reasoningCheck: saved.reasoningCheck,
        gaps: saved.gaps ?? [],
        modelUsed: saved.modelUsed,
      });
    } catch (err) {
      counts.failed += 1;
      log(`[draft] Failed on ${q.id}: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (delayMs > 0 && i < filtered.length - 1) {
      await sleep(delayMs);
    }
  }

  const gapSummary = [...gapCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([tag, count]) => ({ tag, count }));

  log("\n--- Draft Summary ---");
  log(`Processed: ${filtered.length} | draft: ${counts.draft} | held: ${counts.held} | skipped: ${counts.skipped} | failed: ${counts.failed}`);
  if (gapSummary.length > 0) {
    log("Doctrine gaps / hold reasons:");
    for (const g of gapSummary) {
      log(`  - ${g.tag}: ${g.count}`);
    }
  }

  return { counts, gapSummary, results };
}

function parseArgs(argv) {
  const args = { unit: null, limit: null, delayMs: null, local: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--unit" && argv[i + 1]) args.unit = argv[++i];
    else if (a === "--limit" && argv[i + 1]) args.limit = Number(argv[++i]);
    else if (a === "--delay" && argv[i + 1]) args.delayMs = Number(argv[++i]);
    else if (a === "--local") args.local = true;
  }
  return args;
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const args = parseArgs(process.argv.slice(2));
  const here = path.dirname(fileURLToPath(import.meta.url));
  const corpusPath = path.resolve(here, "../database/seeds/data/study-corpus.json");
  const corpus = JSON.parse(readFileSync(corpusPath, "utf8"));

  if (args.local) {
    // Local dry-run against in-memory corpus without requiring MySQL
    const { createFakeRepos } = await import("../tests/helpers/fake-repos.js");
    const repos = createFakeRepos({
      legalSources: corpus.sources,
      studyTopics: corpus.topics,
      caseBriefs: corpus.briefs,
    });
    const config = loadEnv({ ...process.env, NODE_ENV: "test", AI_PROVIDER: process.env.AI_PROVIDER ?? "grounded" });
    const logger = createLogger({ logLevel: "silent" });
    const aiProvider = createAiProvider({ config, logger });
    const aiService = createAiService({ repos, aiProvider, logger });
    const questions = (corpus.pastPapers ?? []).map((p) => ({
      id: p.id,
      title: p.title,
      unitId: p.unitId,
      question: p.question,
    }));
    const out = await runDraftBatch({
      questions,
      aiRepo: repos.ai,
      aiService,
      unit: args.unit,
      limit: args.limit,
      delayMs: args.delayMs ?? 0,
    });
    console.log("\nSample results:", JSON.stringify(out.results, null, 2));
  } else {
    const config = loadEnv(process.env);
    const logger = createLogger(config);
    const pool = createPool(config);
    try {
      const repos = createRepositories(pool);
      const aiProvider = createAiProvider({ config, logger });
      const aiService = createAiService({ repos, aiProvider, logger });
      const [rows] = await pool.execute(
        `SELECT id, title, unit_id AS unitId, question_text AS question FROM past_papers ORDER BY unit_id ASC, exam_year DESC`,
      );
      const delayMs = args.delayMs ?? (config.aiProvider === "grounded" ? 0 : 1500);
      await runDraftBatch({
        questions: rows,
        aiRepo: repos.ai,
        aiService,
        unit: args.unit,
        limit: args.limit,
        delayMs,
      });
    } finally {
      await pool.end();
    }
  }
}
