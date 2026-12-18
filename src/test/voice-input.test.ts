import { describe, expect, it } from "vitest";
import { appendTranscript, mergeSpeechSegments } from "../components/ui/voice-input";

describe("voice-input transcript merging", () => {
  it("collapses Android Chrome cumulative prefix repetitions", () => {
    const segments = [
      "could",
      "could",
      "could you",
      "could you",
      "could you kindly",
      "could you kindly",
      "could you kindly give",
      "could you kindly give me",
      "could you kindly give",
    ];
    expect(mergeSpeechSegments(segments)).toBe("could you kindly give me");
  });

  it("merges word-level overlap without duplicating phrases", () => {
    expect(
      mergeSpeechSegments(["could you kindly", "you kindly give me a case brief"]),
    ).toBe("could you kindly give me a case brief");
  });

  it("appends distinct sentences cleanly", () => {
    expect(
      appendTranscript("Carlill v Carbolic Smoke Ball", "what did the court hold"),
    ).toBe("Carlill v Carbolic Smoke Ball what did the court hold");
  });
});
