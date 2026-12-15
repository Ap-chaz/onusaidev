import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createPool } from "../src/config/database.js";
import { loadEnv } from "../src/config/env.js";
import { contentHash, createEmbeddingsClient } from "../src/integrations/embeddings.js";
import { createStudyRepository } from "../src/repositories/study.repository.js";
import { buildEmbeddingText } from "../src/services/retrieval.service.js";
import { createLogger } from "../src/utils/logger.js";

/**
 * Embed every legal source, case brief and study topic for hybrid retrieval.
 *
 * Idempotent: a row is re-embedded only when the hash of its embedding text differs from the
 * stored content_hash (or when the model/dimensions changed, or --force is given). Rows whose
 * source no longer exists are pruned.
 *
 *   npm run db:embed:corpus              # embed what changed
 *   npm run db:embed:corpus -- --dry-run # report only, no API calls
 *   npm run db:embed:corpus -- --force   # re-embed everything
 *
 * Paced at EMBED_MAX_PER_MINUTE texts per minute (default 80) to respect free-tier limits;
 * 429 responses are retried with waits long enough for the per-minute window to reset.
 */

/**
 * @param {{
 *   studyRepo: any,
 *   embeddings: ReturnType<typeof createEmbeddingsClient>,
 *   force?: boolean,
 *   dryRun?: boolean,
 *   maxPerMinute?: number,
 *   sleep?: (ms: number) => Promise<void>,
 *   log?: (msg: string) => void
 * }} opts
 */
export async function runEmbedCorpus({
  studyRepo,
  embeddings,
  force = false,
  dryRun = false,
  maxPerMinute = 0,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log = () => {},
}) {
  if (!embeddings.enabled || !embeddings.model) {
    throw new Error(
      "Embeddings are not configured. Set EMBEDDING_API_KEY (and optionally EMBEDDING_BASE_URL / EMBEDDING_MODEL).",
    );
  }
  const model = embeddings.model;

  const [sources, briefs, topics, existing] = await Promise.all([
    studyRepo.listSources(),
    studyRepo.listBriefs(),
    studyRepo.listTopics(),
    studyRepo.listEmbeddingHashes({ model }),
  ]);

  /** @type {Array<{ kind: "source" | "brief" | "topic", id: string, text: string, hash: string }>} */
  const rows = [
    ...sources.map((d) => ({ kind: /** @type {const} */ ("source"), id: d.id, doc: d })),
    ...briefs.map((d) => ({ kind: /** @type {const} */ ("brief"), id: d.id, doc: d })),
    ...topics.map((d) => ({ kind: /** @type {const} */ ("topic"), id: d.id, doc: d })),
  ].map(({ kind, id, doc }) => {
    const text = buildEmbeddingText(kind, doc);
    return { kind, id, text, hash: contentHash(text) };
  });

  const pending = rows.filter((r) => force || existing.get(`${r.kind}:${r.id}`) !== r.hash);
  const summary = {
    model,
    total: rows.length,
    unchanged: rows.length - pending.length,
    embedded: 0,
    pruned: 0,
  };
  log(`${rows.length} rows, ${pending.length} need embedding (model ${model}).`);
  if (dryRun) return { ...summary, dryRun: true, pending: pending.length };

  // Free API tiers cap requests per minute (and count every text in a batch), so pace the run.
  const BATCH = maxPerMinute > 0 ? Math.max(1, Math.min(48, Math.floor(maxPerMinute / 2))) : 48;
  for (let i = 0; i < pending.length; i += BATCH) {
    const batch = pending.slice(i, i + BATCH);
    const startedAt = Date.now();
    const vectors = await embeddings.embedDocuments(batch.map((r) => r.text));
    await studyRepo.upsertEmbeddings(
      batch.map((r, j) => ({
        kind: r.kind,
        id: r.id,
        model,
        dimensions: vectors[j].length,
        contentHash: r.hash,
        vector: vectors[j],
      })),
    );
    summary.embedded += batch.length;
    log(`  embedded ${summary.embedded}/${pending.length}`);
    if (maxPerMinute > 0 && i + BATCH < pending.length) {
      const minGap = (batch.length / maxPerMinute) * 60_000;
      await sleep(Math.max(0, minGap - (Date.now() - startedAt)));
    }
  }

  summary.pruned = await studyRepo.pruneEmbeddings({
    model,
    validKeys: new Set(rows.map((r) => `${r.kind}:${r.id}`)),
  });
  if (summary.pruned) log(`Pruned ${summary.pruned} orphaned vectors.`);
  return summary;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const config = loadEnv();
  const logger = createLogger(config);
  const pool = createPool(config);
  try {
    const studyRepo = createStudyRepository(pool);
    const embeddings = createEmbeddingsClient({ config, logger });
    const result = await runEmbedCorpus({
      studyRepo,
      embeddings,
      force: args.has("--force"),
      dryRun: args.has("--dry-run"),
      maxPerMinute: Number(process.env.EMBED_MAX_PER_MINUTE ?? 80),
      log: (m) => console.log(m),
    });
    console.log(JSON.stringify(result));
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
