import { describe, expect, it } from "vitest";

import { stripEmphasisAroundChips } from "@/components/tutor";

describe("stripEmphasisAroundChips", () => {
  it("removes italic markers that wrap a citation chip", () => {
    expect(stripEmphasisAroundChips("In *{{re-mcardle}}*, the court held")).toBe(
      "In {{re-mcardle}}, the court held",
    );
    expect(
      stripEmphasisAroundChips("in *{{roscorla}}, a promise about a horse made after* the sale"),
    ).toBe("in {{roscorla}}, a promise about a horse made after the sale");
  });

  it("leaves ordinary italics and bold alone", () => {
    expect(stripEmphasisAroundChips("*Re McArdle* and **bold {{x}}**")).toBe(
      "*Re McArdle* and **bold {{x}}**",
    );
  });
});
