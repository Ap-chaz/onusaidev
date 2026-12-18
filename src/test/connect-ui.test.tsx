import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { clearAll } from "@/mocks/store";
import { mockConnect } from "@/mocks/connectData";

vi.mock("@/services/api", () => ({
  api: {
    getUnits: async () => [
      { id: "contract", slug: "contract", name: "Law of Contract", code: "Cap. 23", level: "LLB", description: "", documentCount: 1, topics: [] },
    ],
    getBriefs: async () => [
      {
        id: "carlill",
        caseName: "Carlill v Carbolic Smoke Ball Co",
        citation: "[1893] 1 QB 256",
        court: "Court of Appeal",
        year: 1893,
        unitId: "contract",
        facts: "",
        proceduralHistory: "",
        issues: [],
        holding: "",
        ratioDecidendi: "",
        statutesAndCasesCited: [],
        sourceUrl: "",
        treatmentStatus: "good_law",
        lastCheckedAt: "2026-12-01",
      },
    ],
    getSavedLibrary: async () => ({ bookmarks: [], offlineItems: [], notes: [] }),
    getConnectProfile: async () => mockConnect.getMyProfile(),
    updateConnectProfile: async (patch: any) => mockConnect.updateMyProfile(patch),
    verifyConnectCampus: async () => mockConnect.verifyCampusProfile(),
    listConnectRooms: async (type: any) => mockConnect.listRooms(type),
    joinConnectRoom: async (id: string) => mockConnect.joinRoom(id),
    leaveConnectRoom: async (id: string) => mockConnect.leaveRoom(id),
    listConnectPosts: async (id: string) => mockConnect.listPosts(id),
    createConnectPost: async (id: string, input: any) => mockConnect.createPost(id, input),
    deleteConnectPost: async (id: string) => mockConnect.deletePost(id),
    reactConnectPost: async (id: string, r: any) => mockConnect.reactToPost(id, r),
    listConnectBlocks: async () => mockConnect.listBlocks(),
    blockConnectUser: async (id: string) => mockConnect.blockUser(id),
    unblockConnectUser: async (id: string) => mockConnect.unblockUser(id),
    createConnectReport: async (input: any) => mockConnect.createReport(input),
    getConnectLeaderboards: async (p: any) => mockConnect.getLeaderboards(p.scope, p.period),
    listConnectChallenges: async () => mockConnect.listChallenges(),
    getConnectChallenge: async (id: string) => mockConnect.getChallengeDetail(id),
    submitConnectChallengeEntry: async (id: string, text: string) => mockConnect.submitChallengeEntry(id, text),
    voteConnectChallengeEntry: async (cid: string, eid: string) => mockConnect.voteChallengeEntry(cid, eid),
  },
}));

import { ConnectWorkspace, type ConnectTab } from "@/components/connect/connect-workspace";

function Harness({ initialTab = "rooms" }: { initialTab?: ConnectTab }) {
  const [tab, setTab] = useState<ConnectTab>(initialTab);
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <ConnectWorkspace tab={tab} onTabChange={setTab} />
    </QueryClientProvider>
  );
}

describe("Onus Connect UI", () => {
  beforeEach(() => {
    clearAll();
  });

  it("renders rooms, switches to leaderboards and Case of the Week", async () => {
    render(<Harness />);
    await waitFor(() => {
      expect(screen.getByText("Onus Connect")).toBeTruthy();
    });

    await waitFor(() => {
      expect(screen.getByText("Distinguishing Partridge v Crittenden and Carlill in exam problems")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Leaderboards/i }));
    await waitFor(() => {
      expect(screen.getByText("Student Leaderboard")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Case of the Week/i }));
    await waitFor(() => {
      expect(screen.getByText(/Unilateral Offers & Nairobi Retail Promos/i)).toBeTruthy();
    });
  });
});
