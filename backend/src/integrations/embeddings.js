import { createHash } from "node:crypto";

const GEMINI_OPENAI_BASE = "https://generativelanguage.googleapis.com/v1beta/openai";
const OPENAI_BASE = "https://api.openai.com/v1";
// text-embedding-004 was retired by Google in January 2026; gemini-embedding-001 is
// multilingual (100+ languages, including Kiswahili) and is the supported replacement.
const DEFAULT_GEMINI_MODEL = "gemini-embedding-001";
const DEFAULT_OPENAI_MODEL = "text-embedding-3-small";

const BATCH_SIZE = 16;
const QUERY_CACHE_MAX = 200;
const BREAKER_THRESHOLD = 3;
const BREAKER_COOLDOWN_MS = 60_000;

/** @param {string} text */
export function contentHash(text) {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * Scale to unit length so cosine similarity becomes a plain dot product.
 * @param {Float32Array} vec
 */
export function normalizeVector(vec) {
  let sum = 0;
  for (let i = 0; i < vec.length; i += 1) sum += vec[i] * vec[i];
  const norm = Math.sqrt(sum);
  if (!norm) return vec;
  const out = new Float32Array(vec.length);
  for (let i = 0; i < vec.length; i += 1) out[i] = vec[i] / norm;
  return out;
}

/**
 * Cosine similarity of two unit-length vectors of equal length (0 when lengths differ).
 * @param {Float32Array} a
 * @param {Float32Array} b
 */
export function dot(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
  return sum;
}

/** @param {Float32Array} vec */
export function packVector(vec) {
  const buf = Buffer.alloc(vec.length * 4);
  for (let i = 0; i < vec.length; i += 1) buf.writeFloatLE(vec[i], i * 4);
  return buf;
}

/** @param {Buffer | Uint8Array} buf */
export function unpackVector(buf) {
  const view = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  const out = new Float32Array(view.byteLength / 4);
  for (let i = 0; i < out.length; i += 1) out[i] = view.readFloatLE(i * 4);
  return out;
}

/**
 * Resolve which OpenAI-compatible /embeddings endpoint to use, or null when embeddings
 * are not configured. Embeddings are opt-in: an EMBEDDING_API_KEY is required, except that
 * AI_PROVIDER=gemini may reuse its own Gemini key.
 *
 * @param {Partial<import("../config/env.js").AppConfig>} config
 */
export function resolveEmbeddingEndpoint(config) {
  const geminiChat = config.aiProvider === "gemini";
  const apiKey =
    config.embeddingApiKey ?? (geminiChat ? (config.geminiApiKey ?? config.aiApiKey) : null);
  if (!apiKey) return null;
  const baseUrl = (config.embeddingBaseUrl ?? (geminiChat ? GEMINI_OPENAI_BASE : OPENAI_BASE))
    .trim()
    .replace(/\/$/, "");
  const isGemini = baseUrl.includes("generativelanguage.googleapis.com");
  const model = config.embeddingModel ?? (isGemini ? DEFAULT_GEMINI_MODEL : DEFAULT_OPENAI_MODEL);
  return { apiKey, baseUrl, model, isGemini };
}

/**
 * Multilingual embedding client. Never throws from `embedQuery` (returns null so retrieval
 * degrades to lexical-only); `embedDocuments` throws so the CLI can report real failures.
 *
 * @param {{
 *   config: Partial<import("../config/env.js").AppConfig>,
 *   logger: import("pino").Logger,
 *   fetchImpl?: typeof fetch,
 *   now?: () => number
 * }} deps
 */
export function createEmbeddingsClient({
  config,
  logger,
  fetchImpl = fetch,
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  const endpoint = resolveEmbeddingEndpoint(config);
  const dimensions = config.embeddingDimensions ?? 768;
  const timeoutMs = config.embeddingTimeoutMs ?? 4000;
  /** @type {Map<string, Float32Array>} */
  const queryCache = new Map();
  let consecutiveFailures = 0;
  let breakerOpenUntil = 0;

  /** @param {string[]} input @param {number} attemptTimeoutMs */
  async function request(input, attemptTimeoutMs) {
    if (!endpoint) throw new Error("Embeddings are not configured");
    const res = await fetchImpl(`${endpoint.baseUrl}/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${endpoint.apiKey}`,
      },
      body: JSON.stringify({ model: endpoint.model, input, dimensions }),
      signal: AbortSignal.timeout(attemptTimeoutMs),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      const err = new Error(`Embedding request failed (${res.status}): ${detail.slice(0, 200)}`);
      /** @type {any} */ (err).status = res.status;
      throw err;
    }
    const json = await res.json();
    const rows = Array.isArray(json?.data) ? [...json.data] : [];
    rows.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    if (rows.length !== input.length) {
      throw new Error(`Embedding response had ${rows.length} vectors for ${input.length} inputs`);
    }
    return rows.map((row) => {
      const raw = Float32Array.from(row.embedding);
      // Matryoshka-trained models stay valid when truncated, provided we re-normalise.
      return normalizeVector(raw.length > dimensions ? raw.slice(0, dimensions) : raw);
    });
  }

  return {
    enabled: Boolean(endpoint),
    model: endpoint?.model ?? null,
    dimensions,

    /**
     * Embed texts for indexing, in batches, retrying 429/5xx a couple of times.
     * @param {string[]} texts
     * @returns {Promise<Float32Array[]>}
     */
    async embedDocuments(texts) {
      const out = [];
      for (let i = 0; i < texts.length; i += BATCH_SIZE) {
        const batch = texts.slice(i, i + BATCH_SIZE);
        let attempt = 0;
        for (;;) {
          try {
            out.push(...(await request(batch, Math.max(timeoutMs, 30_000))));
            break;
          } catch (err) {
            const status = /** @type {any} */ (err).status;
            const rateLimited = status === 429;
            const retryable = rateLimited || (status >= 500 && status < 600) || !status;
            attempt += 1;
            // Rate limits are per-minute on free tiers, so wait long enough for the window to reset.
            if (!retryable || attempt > (rateLimited ? 6 : 3)) throw err;
            const wait = rateLimited ? Math.min(65_000, 15_000 * attempt) : 750 * 2 ** attempt;
            logger.warn({ status, attempt, waitMs: wait }, "Embedding request throttled; retrying");
            await sleep(wait);
          }
        }
      }
      return out;
    },

    /**
     * Embed a student question. Returns null (never throws) when unavailable so callers
     * can fall back to lexical retrieval.
     * @param {string} text
     * @returns {Promise<Float32Array | null>}
     */
    async embedQuery(text) {
      if (!endpoint) return null;
      const key = text.trim().toLowerCase().slice(0, 600);
      const hit = queryCache.get(key);
      if (hit) return hit;
      if (now() < breakerOpenUntil) return null;
      try {
        const [vec] = await request([text.slice(0, 2000)], timeoutMs);
        consecutiveFailures = 0;
        if (queryCache.size >= QUERY_CACHE_MAX) queryCache.delete(queryCache.keys().next().value);
        queryCache.set(key, vec);
        return vec;
      } catch (err) {
        consecutiveFailures += 1;
        if (consecutiveFailures >= BREAKER_THRESHOLD) {
          breakerOpenUntil = now() + BREAKER_COOLDOWN_MS;
          logger.warn({ err }, "Embedding service unavailable; using lexical retrieval only");
        } else {
          logger.debug({ err }, "Query embedding failed; falling back to lexical retrieval");
        }
        return null;
      }
    },
  };
}
