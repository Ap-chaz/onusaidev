#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../src/config/env.js";
import { resolveProviderEndpoint } from "../src/integrations/problem-pipeline.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(here, "..");
const envPath = path.join(backendRoot, ".env");

if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!(key in process.env)) process.env[key] = val;
  }
}

const config = loadEnv(process.env);

const entries = [
  { key: "AI_MODEL", model: config.aiModel },
  { key: "AI_MODEL_SIMPLE", model: config.aiModelSimple },
  { key: "AI_MODEL_PROBLEM", model: config.aiModelProblem },
  { key: "AI_MODEL_IRAC", model: config.aiModelIrac },
  { key: "AI_MODEL_MOOT", model: config.aiModelMoot },
  { key: "AI_CRITIC_MODEL", model: config.aiCriticModel },
  ...(config.aiFallbackModels ?? []).map((m, idx) => ({
    key: `AI_FALLBACK_MODELS[${idx}]`,
    model: m,
  })),
];

// Also include any raw AI_MODEL_* env vars if defined
for (const [k, v] of Object.entries(process.env)) {
  if (k.startsWith("AI_MODEL_") && v && !entries.some((e) => e.key === k && e.model === v)) {
    entries.push({ key: k, model: v });
  }
}

const byModel = new Map();
for (const entry of entries) {
  if (!entry.model) continue;
  if (!byModel.has(entry.model)) byModel.set(entry.model, []);
  byModel.get(entry.model).push(entry.key);
}

if (!config.aiApiKey && !config.geminiApiKey && !config.groqApiKey) {
  console.error("No AI API key (AI_API_KEY, GEMINI_API_KEY, or GROQ_API_KEY) is set. Cannot ping external models.");
  process.exit(1);
}

const PING_TIMEOUT_MS = Number(process.env.MODEL_PING_TIMEOUT_MS ?? 25_000);

console.log(`Primary provider: ${config.aiProvider} | Ping timeout: ${PING_TIMEOUT_MS}ms`);
console.log("Model".padEnd(40) + "Provider".padEnd(13) + "Status".padEnd(14) + "Latency".padEnd(12) + "Used By");
console.log("-".repeat(110));

let okCount = 0;
for (const [model, keys] of byModel.entries()) {
  const target = resolveProviderEndpoint(config, model);
  if (!target.apiKey) {
    console.log(
      model.padEnd(40) +
        target.provider.padEnd(13) +
        "no_key".padEnd(14) +
        "-".padEnd(12) +
        keys.join(", "),
    );
    continue;
  }
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${target.apiKey}`,
    ...(target.provider === "openrouter"
      ? { "HTTP-Referer": config.appOrigin, "X-Title": "Onus AI" }
      : {}),
  };
  const started = Date.now();
  let statusText = "error";
  let detail = "";
  try {
    const res = await fetch(`${target.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: target.model,
        temperature: 0,
        max_tokens: 128,
        messages: [{ role: "user", content: "Reply with the single word OK." }],
      }),
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
    const latency = Date.now() - started;
    if (res.ok) {
      const json = await res.json().catch(() => null);
      const reply = json?.choices?.[0]?.message?.content?.trim();
      if (reply) {
        statusText = "OK";
        okCount += 1;
      } else {
        statusText = "empty";
      }
    } else if (res.status === 404) {
      statusText = "404";
      detail = (await res.text().catch(() => "")).slice(0, 120);
    } else {
      statusText = `HTTP ${res.status}`;
      detail = (await res.text().catch(() => "")).slice(0, 120);
    }
    console.log(
      model.padEnd(40) +
        target.provider.padEnd(13) +
        statusText.padEnd(14) +
        `${latency}ms`.padEnd(12) +
        keys.join(", ") +
        (detail ? ` (${detail})` : ""),
    );
  } catch (err) {
    const latency = Date.now() - started;
    const isTimeout = err?.name === "TimeoutError" || /timeout|aborted/i.test(String(err?.message));
    statusText = isTimeout ? "timeout" : "error";
    console.log(
      model.padEnd(40) +
        target.provider.padEnd(13) +
        statusText.padEnd(14) +
        `${latency}ms`.padEnd(12) +
        keys.join(", ") +
        (!isTimeout ? ` (${err?.message ?? err})` : ""),
    );
  }
}

console.log("-".repeat(110));
console.log(`Checked ${byModel.size} unique model(s): ${okCount} OK.`);
process.exit(okCount > 0 ? 0 : 1);
