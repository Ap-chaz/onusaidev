/**
 * Onus evaluation suite.
 *
 * Scores the tutor against a fixed question set so any change to retrieval, prompts or models
 * shows up as a number, not a surprise in production.
 *
 *   npm run eval                 offline: retrieval + deterministic grounded answers (no API calls)
 *   npm run eval -- --live       also asks the configured model (needs keys; spends quota)
 *   npm run eval -- --live --limit 8 --category named_case
 *   npm run eval -- --json       machine-readable output
 *
 * Offline mode exercises the lexical retrieval signals only; semantic (embedding) retrieval is
 * not part of the offline score. Live mode is for spot checks of the real model.
 */
import fs from "node:fs";
import { fileURLToPath } from "node:url";

import { createAiProvider } from "../src/integrations/ai-provider.js";
import { verifyAllCitationsAgainstSources } from "../src/integrations/problem-pipeline.js";
import { createGroundingService } from "../src/services/grounding.service.js";
import { createRetrievalService } from "../src/services/retrieval.service.js";

const here = (p) => new URL(p, import.meta.url);
const readJson = (p) => JSON.parse(fs.readFileSync(here(p), "utf8"));

const SW_MARKERS = /\b(na|ya|kwa|wa|katika|ni|la|za|kuwa|hii|huo|mahakama|sheria)\b/gi;
const silent = { warn() {}, debug() {}, info() {}, error() {} };

/** Share of words that are common Kiswahili function words (English text scores near 0). */
export function swahiliDensity(text) {
  const words = String(text ?? "")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return 0;
  return (String(text).match(SW_MARKERS) ?? []).length / words.length;
}

/** @param {any} corpus */
export function createCorpusRetriever(corpus) {
  const briefs = corpus.briefs.map((b) => ({ ...b, ratio: b.ratioDecidendi }));
  const service = createRetrievalService({
    repos: { study: { listBriefs: async () => briefs } },
    logger: silent,
  });
  return (question, unitId = "all") =>
    service.retrieve({ question, unitId, allSources: corpus.sources, allTopics: corpus.topics });
}

/**
 * Evaluate one case. Returns { id, category, passed, checks: [{name, passed, detail}] }.
 * @param {any} testCase
 * @param {{ retrieve: Function, provider: any, live: boolean, grounding?: any }} deps
 */
export async function evaluateCase(testCase, { retrieve, provider, live, grounding }) {
  const checks = [];
  const add = (name, passed, detail = "") => checks.push({ name, passed: Boolean(passed), detail });

  const retrieved = await retrieve(testCase.question, testCase.unitId ?? "all");
  const sources = retrieved.sources ?? [];
  const ids = sources.map((s) => s.id);

  if (testCase.expectNone) {
    add(
      "retrieval refuses",
      sources.length === 0,
      sources.length ? `returned ${ids.join(", ")}` : "",
    );
  } else if (testCase.expectAnyOf) {
    const hit = testCase.expectAnyOf.some((id) => ids.includes(id));
    add(
      "expected source retrieved",
      hit,
      hit ? "" : `wanted ${testCase.expectAnyOf.join("|")}, got ${ids.join(", ") || "nothing"}`,
    );
  }

  const language = testCase.language ?? "en";
  const answer = await provider.generateTutorAnswer({
    question: testCase.question,
    unitId: testCase.unitId ?? "all",
    mode: "explain_simply",
    language,
    sources,
    topic: retrieved.topic ?? null,
    brief: null,
    conversationHistory: [],
    studyLevel: null,
  });
  const md = answer.contentMarkdown ?? "";

  if (testCase.expectNone) {
    add("answer says not covered", answer.verification?.verificationStage === "not_found");
  } else {
    const cites = verifyAllCitationsAgainstSources(md, sources);
    add("every citation matches a retrieved source", cites.passed, cites.unverified?.join(", "));
    add("disclaimer present", /educational legal study aid|msaada wa masomo ya sheria/i.test(md));
  }
  if (testCase.answerMustMention) {
    const found = testCase.answerMustMention.some((w) => md.toLowerCase().includes(w));
    add(
      "treatment flagged in answer",
      found,
      found ? "" : `missing ${testCase.answerMustMention.join("|")}`,
    );
  }
  if (live && !testCase.expectNone && language === "sw") {
    add(
      "answer is in Kiswahili",
      swahiliDensity(md) > 0.12,
      `density ${swahiliDensity(md).toFixed(2)}`,
    );
  }
  if (live && !testCase.expectNone && grounding) {
    const claims = await grounding.checkClaims({ markdown: md, sources, mode: "exam_answer" });
    add(
      "no unsupported statements",
      claims.unsupportedClaims === 0,
      `${claims.unsupportedClaims} flagged`,
    );
  }
  return {
    id: testCase.id,
    category: testCase.category,
    passed: checks.every((c) => c.passed),
    checks,
  };
}

/**
 * @param {{ dataset?: any, corpus?: any, live?: boolean, config?: any, category?: string, limit?: number }} [opts]
 */
export async function runEval({ dataset, corpus, live = false, config, category, limit } = {}) {
  dataset ??= readJson("./dataset.json");
  corpus ??= readJson("../database/seeds/data/study-corpus.json");
  const provider = createAiProvider({
    config: live ? config : { aiProvider: "grounded" },
    logger: silent,
  });
  const grounding = live
    ? createGroundingService({ aiProvider: provider, logger: silent })
    : undefined;
  const retrieve = createCorpusRetriever(corpus);

  let cases = dataset.cases;
  if (category) cases = cases.filter((c) => c.category === category);
  if (limit) cases = cases.slice(0, limit);

  const results = [];
  for (const c of cases)
    results.push(await evaluateCase(c, { retrieve, provider, live, grounding }));

  /** @type {Record<string, { passed: number, total: number, rate: number }>} */
  const byCategory = {};
  for (const r of results) {
    const entry = (byCategory[r.category] ??= { passed: 0, total: 0, rate: 0 });
    entry.total += 1;
    if (r.passed) entry.passed += 1;
  }
  for (const entry of Object.values(byCategory)) entry.rate = entry.passed / entry.total;
  const passed = results.filter((r) => r.passed).length;
  return {
    live,
    total: results.length,
    passed,
    rate: results.length ? passed / results.length : 0,
    byCategory,
    results,
  };
}

/** Compare category rates with the stored minimums. Returns the list of regressions. */
export function findRegressions(report, thresholds) {
  const out = [];
  for (const [cat, min] of Object.entries(thresholds.categories ?? {})) {
    const got = report.byCategory[cat]?.rate ?? 0;
    if (got + 1e-9 < min) out.push({ category: cat, min, got });
  }
  if ((report.rate ?? 0) + 1e-9 < (thresholds.overall ?? 0)) {
    out.push({ category: "overall", min: thresholds.overall, got: report.rate });
  }
  return out;
}

function printReport(report) {
  const pct = (n) => `${Math.round(n * 100)}%`;
  console.log(
    `\nOnus eval (${report.live ? "live model" : "offline"}): ${report.passed}/${report.total} cases passed (${pct(report.rate)})\n`,
  );
  for (const [cat, s] of Object.entries(report.byCategory)) {
    console.log(
      `  ${cat.padEnd(12)} ${String(s.passed).padStart(2)}/${String(s.total).padEnd(2)} ${pct(s.rate)}`,
    );
  }
  const failed = report.results.filter((r) => !r.passed);
  if (failed.length) console.log("\nFailures:");
  for (const r of failed) {
    for (const c of r.checks.filter((x) => !x.passed)) {
      console.log(`  - ${r.id}: ${c.name}${c.detail ? ` (${c.detail})` : ""}`);
    }
  }
  console.log("");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (name) => args.includes(`--${name}`);
  const value = (name) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  let config;
  if (flag("live")) {
    await import("dotenv/config");
    const { loadEnv } = await import("../src/config/env.js");
    config = loadEnv();
  }
  const report = await runEval({
    live: flag("live"),
    config,
    category: value("category"),
    limit: value("limit") ? Number(value("limit")) : undefined,
  });
  if (flag("json")) console.log(JSON.stringify(report, null, 2));
  else printReport(report);
  if (!flag("live")) {
    const regressions = findRegressions(report, readJson("./thresholds.json"));
    if (regressions.length) {
      console.error("Regressions:", regressions);
      process.exitCode = 1;
    }
  }
}
