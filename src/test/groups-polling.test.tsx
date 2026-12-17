import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { StudyGroup } from "@/types/api";

function makeGroup(messages: { id: string; text: string }[]): StudyGroup {
  return {
    id: "g1",
    name: "Contract Circle",
    unitId: "contract",
    inviteCode: "ONUS-AAAA",
    members: [{ id: "me", name: "You", role: "owner" }],
    reading: [],
    sharedBriefIds: [],
    notes: [],
    messages: messages.map((m) => ({
      id: m.id,
      author: "Brian",
      text: m.text,
      createdAt: "2026-12-15T09:00:00.000Z",
    })),
    deck: [],
    moots: [],
  };
}

const getGroups = vi
  .fn()
  .mockResolvedValueOnce([makeGroup([{ id: "m1", text: "First message" }])])
  .mockResolvedValueOnce([makeGroup([{ id: "m1", text: "First message" }, { id: "m2", text: "New message" }])]);

vi.mock("@/services/api", () => ({ api: { getGroups: () => getGroups() } }));

import { useGroups } from "@/components/groups/use-group-polling";

function Harness() {
  const groups = useGroups();
  const group = groups.data?.[0];
  return (
    <div>
      <span data-testid="status">{groups.status}</span>
      {group?.messages.map((m) => <p key={m.id}>{m.text}</p>)}
    </div>
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Study group live updates", () => {
  it("shows a new message after the poll refetch", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>,
    );
    await vi.waitFor(() => expect(screen.getByText("First message")).toBeInTheDocument());
    expect(screen.queryByText("New message")).not.toBeInTheDocument();
    expect(getGroups).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(12_000);
    });
    await vi.waitFor(() => expect(screen.getByText("New message")).toBeInTheDocument());
    expect(getGroups).toHaveBeenCalledTimes(2);
  });

  it("does not poll when the window is not focused", async () => {
    vi.useFakeTimers();
    getGroups.mockClear();
    getGroups.mockImplementation(async () => [makeGroup([{ id: "m1", text: "First message" }])]);
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>,
    );
    await vi.waitFor(() => expect(screen.getByText("First message")).toBeInTheDocument());
    expect(getGroups).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(getGroups).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});
