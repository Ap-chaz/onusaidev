import { describe, expect, it } from "vitest";

import { readChatCompletionStream } from "../src/integrations/ai-provider.js";
import { resolveModelForMode } from "../src/integrations/problem-pipeline.js";
import {
  createGroundingService,
  lexicalSupport,
  splitClaims,
} from "../src/services/grounding.service.js";
import { classifyDifficulty } from "../src/utils/difficulty.js";

const carlill = {
  id: "carlill",
  type: "case",
  title: "Carlill v Carbolic Smoke Ball Co",
  shortLabel: "Carlill",
  citation: "[1893] 1 QB 256",
  ratio:
    "An advertisement showing clear intent to be bound is a unilateral offer accepted by performance of the stated conditions.",
};

describe("classifyDifficulty", () => {
  it("treats a short definition as simple", () => {
    expect(classifyDifficulty({ question: "What is consideration?", mode: "explain_simply" })).toBe(
      "simple",
    );
  });
  it("treats comparative, multi-source questions as complex", () => {
    expect(
      classifyDifficulty({
        question:
          "Critically compare the doctrine of frustration with force majeure and evaluate to what extent Kenyan courts accept it?",
        mode: "exam_answer",
        sourcesCount: 5,
      }),
    ).toBe("complex");
  });
  it("defaults to standard", () => {
    expect(
      classifyDifficulty({
        question: "Explain the rule in Carlill and why it matters",
        mode: "explain_simply",
      }),
    ).toBe("standard");
  });
});

describe("model routing", () => {
  const config = {
    aiProvider: "openai",
    aiModel: "base",
    aiModelSimple: "cheap",
    aiModelIrac: "strong",
    aiModelProblem: "problem",
    aiModelMoot: "moot",
  };
  it("upgrades complex and downgrades simple, never touching problem or moot", () => {
    expect(resolveModelForMode(config, "explain_simply", false, "complex")).toBe("strong");
    expect(resolveModelForMode(config, "exam_answer", false, "simple")).toBe("cheap");
    expect(resolveModelForMode(config, "explain_simply", false, "standard")).toBe("cheap");
    expect(resolveModelForMode(config, "moot", false, "complex")).toBe("moot");
    expect(resolveModelForMode(config, "explain_simply", true, "simple")).toBe("problem");
  });
  it("can be switched off", () => {
    const off = { ...config, aiModelRouting: false };
    expect(resolveModelForMode(off, "explain_simply", false, "complex")).toBe("cheap");
    expect(resolveModelForMode(off, "exam_answer", false, "simple")).toBe("strong");
  });
});

describe("claim-level grounding", () => {
  const supported =
    "In Carlill, the court held an advertisement showing clear intent to be bound is a unilateral offer.";
  const invented =
    "Carlill established that every oral promise made on a radio programme creates a binding trust over land.";
  const md = `## Answer\n\n${supported} ${invented}\n\nEducational legal study aid only — not a substitute for professional legal advice.`;

  it("extracts only sentences that name a source", () => {
    const claims = splitClaims(
      `${md}\n\nContracts are important in commerce generally and daily life.`,
      [carlill],
    );
    expect(claims).toHaveLength(2);
  });
  it("scores overlap with the source text", () => {
    expect(lexicalSupport(supported, carlill)).toBeGreaterThan(0.25);
    expect(lexicalSupport(invented, carlill)).toBeLessThan(0.25);
  });
  it("marks only claims the judge calls unsupported", async () => {
    const grounding = createGroundingService({
      aiProvider: { completeJson: async () => ({ results: [{ id: 0, supported: false }] }) },
      logger: console,
    });
    const out = await grounding.checkClaims({
      markdown: md,
      sources: [carlill],
      mode: "exam_answer",
    });
    expect(out.unsupportedClaims).toBe(1);
    expect(out.markdown).toContain(`${invented} *(unverified)*`);
    expect(out.markdown).not.toContain(`${supported} *(unverified)*`);
  });
  it("never edits text without a judge", async () => {
    const out = await createGroundingService({ aiProvider: {} }).checkClaims({
      markdown: md,
      sources: [carlill],
      mode: "exam_answer",
    });
    expect(out.weakClaims).toBe(1);
    expect(out.markdown).toBe(md);
  });
  it("leaves the answer alone when the judge fails", async () => {
    const out = await createGroundingService({
      aiProvider: { completeJson: async () => null },
    }).checkClaims({ markdown: md, sources: [carlill], mode: "exam_answer" });
    expect(out.unsupportedClaims).toBe(0);
    expect(out.markdown).toBe(md);
  });
});

describe("readChatCompletionStream", () => {
  it("parses SSE chunks split across reads and ignores [DONE]", async () => {
    const lines =
      'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\ndata: {"choices":[{"delta":{"content":"lo"}}]}\n\ndata: [DONE]\n\n';
    const bytes = new TextEncoder().encode(lines);
    const body = new ReadableStream({
      start(c) {
        c.enqueue(bytes.slice(0, 30));
        c.enqueue(bytes.slice(30));
        c.close();
      },
    });
    const seen = [];
    const out = await readChatCompletionStream(new Response(body), (d) => seen.push(d));
    expect(out).toEqual({ text: "Hello", started: true });
    expect(seen).toEqual(["Hel", "lo"]);
  });
});
