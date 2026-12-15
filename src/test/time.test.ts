import { describe, expect, it } from "vitest";

import { formatEatTime } from "@/lib/time";

describe("formatEatTime", () => {
  it("formats UTC times in East Africa Time", () => {
    expect(formatEatTime("2026-12-15T15:54:00.000Z")).toBe("15 Dec, 18:54");
    expect(formatEatTime("2026-12-15T21:05:00.000Z")).toBe("16 Dec, 00:05");
    expect(formatEatTime("2026-01-01T00:00:00.000Z")).toBe("01 Jan, 03:00");
  });

  it("accepts Date objects and handles midnight as 00:00", () => {
    expect(formatEatTime(new Date("2026-12-15T21:00:00.000Z"))).toBe("16 Dec, 00:00");
  });
});
