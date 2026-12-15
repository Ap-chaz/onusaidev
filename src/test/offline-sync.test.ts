import { describe, expect, it } from "vitest";

import {
  applyOfflineBriefRefresh,
  cleanOfflineLibrary,
  planOfflineBriefRefresh,
} from "@/lib/offline-store";
import type { CaseBrief, SavedLibrary } from "@/types/api";

function brief(overrides: Partial<CaseBrief> = {}): CaseBrief {
  return {
    id: "carlill",
    unitId: "contract",
    caseName: "Carlill v Carbolic Smoke Ball Co",
    citation: "[1893] 1 QB 256",
    court: "Court of Appeal",
    year: 1893,
    facts: "Old facts",
    proceduralHistory: "",
    issues: [],
    holding: "Old holding",
    ratioDecidendi: "Old ratio",
    statutesAndCasesCited: [],
    sourceUrl: "https://www.bailii.org/",
    lastCheckedAt: "2026-11-24",
    treatmentStatus: "good_law",
    citedAuthorities: [],
    citedBy: [],
    ...overrides,
  };
}

describe("offline pack refresh", () => {
  it("updates changed sources, removes gone sources and keeps equal ones", () => {
    const cached = [
      brief({ id: "same" }),
      brief({ id: "changed", holding: "Old holding" }),
      brief({ id: "gone" }),
    ];
    const server = [
      brief({ id: "same" }),
      brief({ id: "changed", holding: "New holding", lastCheckedAt: "2026-12-15" }),
      brief({ id: "new-on-server" }),
    ];
    const plan = planOfflineBriefRefresh(cached, server);
    expect(plan.unchangedIds).toEqual(["same"]);
    expect(plan.updated.map((b) => b.id)).toEqual(["changed"]);
    expect(plan.updated[0]?.holding).toBe("New holding");
    expect(plan.removedIds).toEqual(["gone"]);
  });

  it("applies the plan to a cache store and never touches notes", async () => {
    const store: { briefs: Map<string, CaseBrief>; puts: string[]; removes: string[] } = {
      briefs: new Map(),
      puts: [],
      removes: [],
    };
    const plan = planOfflineBriefRefresh(
      [brief({ id: "changed" }), brief({ id: "gone" })],
      [brief({ id: "changed", treatmentStatus: "overruled" })],
    );
    await applyOfflineBriefRefresh(plan, {
      put: async (b) => {
        store.briefs.set(b.id, b);
        store.puts.push(b.id);
      },
      remove: async (id) => {
        store.briefs.delete(id);
        store.removes.push(id);
      },
    });
    expect(store.puts).toEqual(["changed"]);
    expect(store.removes).toEqual(["gone"]);
    expect(store.briefs.get("changed")?.treatmentStatus).toBe("overruled");
  });

  it("removes orphan offline entries but keeps the user's notes", () => {
    const library: SavedLibrary = {
      notes: [
        {
          id: "n1",
          targetId: "gone",
          targetLabel: "Removed case",
          body: "My own note",
          createdAt: "2026-12-01T10:00:00.000Z",
        },
      ],
      bookmarks: [],
      offlineSources: ["carlill", "gone", "art50"],
      offlineItems: [
        {
          id: "carlill",
          index: 1,
          title: "Carlill",
          type: "case",
          citation: "[1893] 1 QB 256",
          excerpt: "",
          sourceUrl: "",
          lastCheckedAt: "2026-12-15",
          verified: true,
        },
        {
          id: "gone",
          index: 2,
          title: "Removed case",
          type: "case",
          citation: "[1900] 1 AC 1",
          excerpt: "",
          sourceUrl: "",
          lastCheckedAt: "2026-12-15",
          verified: true,
        },
      ],
      packs: [],
    };
    const cleaned = cleanOfflineLibrary(library, new Set(["carlill", "art50"]));
    expect(cleaned.offlineSources).toEqual(["carlill", "art50"]);
    expect(cleaned.offlineItems?.map((s) => s.id)).toEqual(["carlill"]);
    expect(cleaned.notes).toEqual(library.notes);
    expect(cleaned.notes[0]?.body).toBe("My own note");
  });
});
