#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../src/config/env.js";
import { createDbPool } from "../src/database/pool.js";
import { createAiRepository } from "../src/repositories/ai.repository.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(here, "..");
const envPath = path.join(backendRoot, ".env");

if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!(k in process.env)) process.env[k] = v;
  }
}

const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const pref = `--${name}=`;
  const hit = args.find((a) => a.startsWith(pref));
  return hit ? hit.slice(pref.length) : fallback;
};

const unitId = getArg("unit", "all");
const status = getArg("status", "all");
const outDir = path.join(backendRoot, "exports");
fs.mkdirSync(outDir, { recursive: true });

const config = loadEnv(process.env);
const pool = createDbPool(config);
const aiRepo = createAiRepository(pool);

try {
  const rows = await aiRepo.listReviewedAnswers({ unitId, status });
  const mdLines = [
    `# Onus AI — Questions & Draft Answers Export`,
    `Filter: unit=${unitId}, status=${status} | Total: ${rows.length}`,
    "",
  ];
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    mdLines.push(
      `---`,
      `## ${i + 1}. [${r.unitId}] ${r.questionId ?? r.id} (${r.status})`,
      `- **Reasoning check:** ${r.reasoningCheck ?? "not_run"}`,
      `- **Model:** ${r.modelUsed ?? "unknown"}`,
      `- **Sources:** ${(r.sources ?? []).join(", ") || "none"}`,
      r.gaps?.length ? `- **Gaps / Notes:** ${r.gaps.join("; ")}` : null,
      r.reviewerNote ? `- **Reviewer Note:** ${r.reviewerNote}` : null,
      "",
      `### Question`,
      r.questionText ?? "",
      "",
      `### Draft Answer`,
      r.correctedAnswerMarkdown || r.answerMarkdown || "",
      "",
    );
  }
  const slug = `reviewed-answers-${unitId}-${status}`;
  const mdPath = path.join(outDir, `${slug}.md`);
  const jsonPath = path.join(outDir, `${slug}.json`);
  fs.writeFileSync(mdPath, mdLines.filter((l) => l !== null).join("\n"), "utf8");
  fs.writeFileSync(jsonPath, JSON.stringify(rows, null, 2), "utf8");
  console.log(`Exported ${rows.length} row(s) to:\n  - ${mdPath}\n  - ${jsonPath}`);
} finally {
  await pool.end();
}
