import { afterEach, describe, expect, it, vi } from "vitest";

function sse(chunks: string[]): Response {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(c) {
        for (const ch of chunks) c.enqueue(enc.encode(ch));
        c.close();
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );
}

async function load(response: Response) {
  vi.resetModules();
  vi.stubEnv("VITE_AI_API_MODE", "live");
  vi.doMock("@/services/http", async (orig) => ({
    ...(await orig<typeof import("@/services/http")>()),
    liveFetch: async () => response,
  }));
  return (await import("@/services/api")).api;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("@/services/http");
});

const req = { unitId: "contract", mode: "explain_simply" as const, question: "Explain Carlill" };

describe("askTutorStream", () => {
  it("renders deltas live and returns the final persisted message", async () => {
    const final = { chatId: "c1", userMessage: { id: "u" }, assistantMessage: { id: "a" } };
    const api = await load(
      sse([
        'event: status\ndata: {"stage":"writing"}\n\nevent: delta\ndata: {"te',
        'xt":"Hel"}\n\nevent: delta\ndata: {"text":"lo"}\n\n',
        `event: final\ndata: ${JSON.stringify({ data: final })}\n\n`,
      ]),
    );
    const seen: string[] = [];
    const stages: string[] = [];
    const out = await api.askTutorStream(req, {
      onDelta: (t) => seen.push(t),
      onStatus: (s) => stages.push(s),
    });
    expect(seen.join("")).toBe("Hello");
    expect(stages).toEqual(["writing"]);
    expect(out.chatId).toBe("c1");
  });

  it("surfaces a mid-stream error event", async () => {
    const api = await load(sse(['event: error\ndata: {"message":"Model timed out"}\n\n']));
    await expect(api.askTutorStream(req)).rejects.toThrow("Model timed out");
  });

  it("fails clearly when the stream ends without a final message", async () => {
    const api = await load(sse(['event: delta\ndata: {"text":"Hi"}\n\n']));
    await expect(api.askTutorStream(req)).rejects.toThrow(/ended early/);
  });
});

describe("stream status details", () => {
  it("passes the optional detail to onStatus", async () => {
    const final = { chatId: "c", userMessage: { id: "u" }, assistantMessage: { id: "a" } };
    const api = await load(
      sse([
        'event: status\ndata: {"stage":"researching","detail":"Found 3 issues"}\n\n',
        `event: final\ndata: ${JSON.stringify({ data: final })}\n\n`,
      ]),
    );
    const seen: Array<[string, string | undefined]> = [];
    await api.askTutorStream(req, { onStatus: (s, d) => seen.push([s, d]) });
    expect(seen).toEqual([["researching", "Found 3 issues"]]);
  });
});
