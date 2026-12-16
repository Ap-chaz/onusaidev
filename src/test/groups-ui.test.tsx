import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { CaseBrief, LegalUnit, SavedLibrary, StudyGroup } from "@/types/api";

const briefs: CaseBrief[] = [
  {
    id: "carlill",
    unitId: "contract",
    caseName: "Carlill v Carbolic Smoke Ball Co",
    citation: "[1893] 1 QB 256",
    court: "Court of Appeal",
    year: 1893,
    facts: "",
    proceduralHistory: "",
    issues: [],
    holding: "",
    ratioDecidendi: "",
    statutesAndCasesCited: [],
    sourceUrl: "",
    lastCheckedAt: "2026-11-24",
    treatmentStatus: "good_law",
    citedAuthorities: [],
    citedBy: [],
  },
  {
    id: "dunlop",
    unitId: "contract",
    caseName: "Dunlop Pneumatic Tyre Co v Selfridge",
    citation: "[1915] AC 847",
    court: "House of Lords",
    year: 1915,
    facts: "",
    proceduralHistory: "",
    issues: [],
    holding: "",
    ratioDecidendi: "",
    statutesAndCasesCited: [],
    sourceUrl: "",
    lastCheckedAt: "2026-11-24",
    treatmentStatus: "good_law",
    citedAuthorities: [],
    citedBy: [],
  },
];

const units: LegalUnit[] = [
  {
    id: "contract",
    slug: "contract",
    name: "Law of Contract",
    code: "Cap. 23",
    level: "LLB",
    description: "",
    documentCount: 2,
    topics: [],
  },
];

const saved: SavedLibrary = {
  notes: [],
  bookmarks: [
    {
      id: "art50",
      index: 1,
      title: "Art. 50(1)",
      shortLabel: "Art. 50(1)",
      type: "constitution",
      citation: "2010",
      excerpt: "",
      sourceUrl: "",
      lastCheckedAt: "2026-11-24",
      verified: true,
    },
  ],
  offlineSources: [],
  offlineItems: [],
  packs: [],
};

vi.mock("@/services/api", () => ({
  api: {
    getUnits: vi.fn(async () => units),
    getBriefs: vi.fn(async () => briefs),
    getSavedLibrary: vi.fn(async () => saved),
    getMootProblems: vi.fn(async () => []),
    addGroupNote: vi.fn(),
    postGroupMessage: vi.fn(),
    toggleGroupReading: vi.fn(),
    addGroupReading: vi.fn(),
    addGroupCard: vi.fn(),
    reviewGroupCard: vi.fn(),
    startGroupMoot: vi.fn(),
    closeGroupMoot: vi.fn(),
  },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    search,
    className,
    children,
  }: {
    to: string;
    search?: Record<string, string>;
    className?: string;
    children: ReactNode;
  }) => {
    const query = new URLSearchParams(search ?? {}).toString();
    return (
      <a className={className} data-to={to} data-search={query} href={`${to}?${query}`}>
        {children}
      </a>
    );
  },
}));

import { GroupWorkspace } from "@/components/groups/group-workspace";

const group: StudyGroup = {
  id: "g1",
  name: "Contract Circle",
  unitId: "contract",
  inviteCode: "ONUS-AAAA",
  members: [{ id: "me", name: "You", role: "owner" }],
  reading: [],
  sharedBriefIds: ["carlill"],
  notes: [],
  messages: [
    { id: "m1", author: "You", text: "Read this", sourceId: "carlill", createdAt: "2026-12-15T09:00:00.000Z" },
  ],
  deck: [],
  moots: [],
};

function renderWorkspace() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <GroupWorkspace group={group} />
    </QueryClientProvider>,
  );
}

describe("Study group pickers and chips", () => {
  it("fills the brief and source dropdowns from existing data", async () => {
    renderWorkspace();
    const briefSelect = screen.getByLabelText("Annotate a brief");
    const sourceSelect = screen.getByLabelText("Attach a verified source card");
    await waitFor(() => expect(Array.from((briefSelect as HTMLSelectElement).options).map((o) => o.text)).toContain("Dunlop Pneumatic Tyre Co v Selfridge, 1915"));
    expect(Array.from((briefSelect as HTMLSelectElement).options).map((o) => o.text)).toEqual([
      "No brief",
      "Carlill v Carbolic Smoke Ball Co, 1893",
      "Dunlop Pneumatic Tyre Co v Selfridge, 1915",
    ]);
    await waitFor(() => expect(Array.from((sourceSelect as HTMLSelectElement).options).map((o) => o.text)).toContain("Art. 50(1)"));
    expect(Array.from((sourceSelect as HTMLSelectElement).options).map((o) => o.text)).not.toContain(
      "Giella, 1973",
    );
    fireEvent.change(briefSelect, { target: { value: "dunlop" } });
    expect((briefSelect as HTMLSelectElement).value).toBe("dunlop");
  });

  it("makes shared brief and attached source chips clickable", async () => {
    renderWorkspace();
    const sharedChip = document.querySelector(".reading-chips a.chip-button");
    expect(sharedChip).toHaveAttribute("data-to", "/app/briefs");
    expect(sharedChip).toHaveAttribute("data-search", "tab=briefs&unit=all&q=&case=carlill&node=");
    fireEvent.click(sharedChip as Element);
    expect(sharedChip).toHaveAttribute("href", "/app/briefs?tab=briefs&unit=all&q=&case=carlill&node=");

    const sourceChip = screen.getByText("Carlill, 1893", { selector: ".attached-source a" });
    expect(sourceChip).toHaveAttribute("data-to", "/app/briefs");
    expect(sourceChip).toHaveAttribute("data-search", "tab=graph&unit=all&q=&case=&node=carlill");
    fireEvent.click(sourceChip);
    expect(sourceChip).toHaveAttribute("href", "/app/briefs?tab=graph&unit=all&q=&case=&node=carlill");
  });
});
