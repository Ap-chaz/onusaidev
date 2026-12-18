import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Flag, MessageSquare, Plus } from "lucide-react";
import { api } from "@/services/api";
import { useGroupPickers } from "@/components/groups/source-options";
import { formatEatTime } from "@/lib/time";
import type { ConnectRoomType } from "@/types/api";

export function ConnectAdminPanel() {
  const client = useQueryClient();
  const pickers = useGroupPickers();
  const [roomName, setRoomName] = useState("");
  const [roomDesc, setRoomDesc] = useState("");
  const [roomType, setRoomType] = useState<ConnectRoomType>("unit");
  const [roomUnit, setRoomUnit] = useState("contract");
  const [roomRegion, setRoomRegion] = useState("Nairobi");

  const [briefId, setBriefId] = useState("carlill");
  const [chalTitle, setChalTitle] = useState("");
  const [chalPrompt, setChalPrompt] = useState("");
  const [chalDays, setChalDays] = useState(7);

  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [actionById, setActionById] = useState<Record<string, string>>({});

  const reportsQuery = useQuery({
    queryKey: ["admin", "connect", "reports"],
    queryFn: api.adminListConnectReports,
  });
  const roomsQuery = useQuery({
    queryKey: ["admin", "connect", "rooms"],
    queryFn: api.adminListConnectRooms,
  });
  const challengesQuery = useQuery({
    queryKey: ["admin", "connect", "challenges"],
    queryFn: api.adminListConnectChallenges,
  });

  const reviewMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "in_review" | "resolved" | "dismissed" }) =>
      api.adminReviewConnectReport(id, {
        status,
        reviewerNote: noteById[id] ?? "",
        actionTaken: actionById[id] ?? "none",
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["admin", "connect", "reports"] });
      await client.invalidateQueries({ queryKey: ["audit"] });
    },
  });

  const createRoomMut = useMutation({
    mutationFn: () =>
      api.adminCreateConnectRoom({
        name: roomName.trim(),
        description: roomDesc.trim(),
        roomType,
        ...(roomType === "unit" ? { unitId: roomUnit } : {}),
        ...(roomType === "region" ? { region: roomRegion } : {}),
      }),
    onSuccess: async () => {
      setRoomName("");
      setRoomDesc("");
      await client.invalidateQueries({ queryKey: ["admin", "connect", "rooms"] });
      await client.invalidateQueries({ queryKey: ["connect", "rooms"] });
    },
  });

  const archiveRoomMut = useMutation({
    mutationFn: ({ roomId, isArchived }: { roomId: string; isArchived: boolean }) =>
      api.adminUpdateConnectRoom(roomId, { isArchived }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["admin", "connect", "rooms"] });
      await client.invalidateQueries({ queryKey: ["connect", "rooms"] });
    },
  });

  const createChalMut = useMutation({
    mutationFn: () => {
      const now = Date.now();
      return api.adminCreateConnectChallenge({
        briefId,
        title: chalTitle.trim(),
        prompt: chalPrompt.trim(),
        startsAt: new Date(now).toISOString(),
        endsAt: new Date(now + chalDays * 86_400_000).toISOString(),
      });
    },
    onSuccess: async () => {
      setChalTitle("");
      setChalPrompt("");
      await client.invalidateQueries({ queryKey: ["admin", "connect", "challenges"] });
      await client.invalidateQueries({ queryKey: ["connect", "challenges"] });
    },
  });

  const cancelChalMut = useMutation({
    mutationFn: ({ id, cancelled }: { id: string; cancelled: boolean }) =>
      api.adminUpdateConnectChallenge(id, { cancelled }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["admin", "connect", "challenges"] });
      await client.invalidateQueries({ queryKey: ["connect", "challenges"] });
    },
  });

  return (
    <div className="connect-stack connect-admin">
      <section className="card">
        <h2>
          <Flag size={18} /> Connect Report Queue
        </h2>
        {!(reportsQuery.data ?? []).length ? (
          <p className="muted">No Connect reports in the queue.</p>
        ) : (
          <div className="connect-posts">
            {(reportsQuery.data ?? []).map((r) => (
              <div key={r.id} className="card connect-post">
                <div className="connect-post-meta">
                  <div className="connect-author">
                    <strong>{r.targetType}</strong>
                    <span className="neutral-badge">{r.reason}</span>
                    <span className="neutral-badge">{r.status}</span>
                  </div>
                  <span className="muted">
                    {r.reporterHandle ? `@${r.reporterHandle} · ` : ""}
                    {formatEatTime(r.createdAt)}
                  </span>
                </div>
                <p>{r.notes || "No notes provided."}</p>
                {r.status !== "resolved" && r.status !== "dismissed" && (
                  <div className="connect-composer-foot">
                    <select
                      aria-label="Moderation action"
                      value={actionById[r.id] ?? "none"}
                      onChange={(e) =>
                        setActionById((prev) => ({ ...prev, [r.id]: e.target.value }))
                      }
                    >
                      <option value="none">No content action</option>
                      <option value="hide_post">Hide post</option>
                      <option value="remove_post">Remove post</option>
                      <option value="hide_entry">Hide challenge entry</option>
                      <option value="suspend_profile">Hide public profile</option>
                    </select>
                    <input
                      placeholder="Reviewer note..."
                      value={noteById[r.id] ?? ""}
                      onChange={(e) => setNoteById((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    />
                    <button
                      type="button"
                      className="primary"
                      onClick={() => reviewMut.mutate({ id: r.id, status: "resolved" })}
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      className="ghost"
                      onClick={() => reviewMut.mutate({ id: r.id, status: "dismissed" })}
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <h2>
          <MessageSquare size={18} /> Manage Connect Rooms
        </h2>
        <form
          className="connect-form"
          onSubmit={(e) => {
            e.preventDefault();
            createRoomMut.mutate();
          }}
        >
          <div className="connect-grid-2">
            <label className="field">
              <span>Room name</span>
              <input value={roomName} onChange={(e) => setRoomName(e.target.value)} required />
            </label>
            <label className="field">
              <span>Room type</span>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value as ConnectRoomType)}
              >
                <option value="unit">Unit</option>
                <option value="campus">Campus</option>
                <option value="region">Region</option>
              </select>
            </label>
            {roomType === "unit" && (
              <label className="field">
                <span>Unit</span>
                <select value={roomUnit} onChange={(e) => setRoomUnit(e.target.value)}>
                  {pickers.units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {roomType === "region" && (
              <label className="field">
                <span>Region</span>
                <input value={roomRegion} onChange={(e) => setRoomRegion(e.target.value)} />
              </label>
            )}
            <label className="field">
              <span>Description</span>
              <input value={roomDesc} onChange={(e) => setRoomDesc(e.target.value)} />
            </label>
          </div>
          <div className="connect-actions">
            <button type="submit" className="primary" disabled={createRoomMut.isPending}>
              <Plus size={15} /> Create Room
            </button>
          </div>
        </form>
        <div className="connect-room-list" style={{ marginTop: 12 }}>
          {(roomsQuery.data ?? []).map((rm) => (
            <div key={rm.id} className="connect-room-item">
              <div>
                <strong>{rm.name}</strong>{" "}
                <span className="muted">
                  ({rm.roomType} · {rm.isArchived ? "archived" : "active"})
                </span>
              </div>
              <button
                type="button"
                className="ghost"
                onClick={() => archiveRoomMut.mutate({ roomId: rm.id, isArchived: !rm.isArchived })}
              >
                {rm.isArchived ? "Restore" : "Archive"}
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>
          <Award size={18} /> Schedule Case of the Week
        </h2>
        <form
          className="connect-form"
          onSubmit={(e) => {
            e.preventDefault();
            createChalMut.mutate();
          }}
        >
          <div className="connect-grid-2">
            <label className="field">
              <span>Case brief</span>
              <select value={briefId} onChange={(e) => setBriefId(e.target.value)}>
                {pickers.briefs.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Duration (days)</span>
              <input
                type="number"
                min={1}
                max={30}
                value={chalDays}
                onChange={(e) => setChalDays(Number(e.target.value))}
              />
            </label>
          </div>
          <label className="field">
            <span>Challenge title</span>
            <input value={chalTitle} onChange={(e) => setChalTitle(e.target.value)} required />
          </label>
          <label className="field">
            <span>IRAC prompt</span>
            <textarea
              rows={3}
              value={chalPrompt}
              onChange={(e) => setChalPrompt(e.target.value)}
              minLength={10}
              required
            />
          </label>
          <div className="connect-actions">
            <button type="submit" className="primary" disabled={createChalMut.isPending}>
              <Plus size={15} /> Schedule Challenge
            </button>
          </div>
        </form>
        <div className="connect-room-list" style={{ marginTop: 12 }}>
          {(challengesQuery.data ?? []).map((c) => (
            <div key={c.id} className="connect-room-item">
              <div>
                <strong>{c.title}</strong>{" "}
                <span className="muted">
                  ({c.status} · {c.entryCount} entries)
                </span>
              </div>
              <button
                type="button"
                className="ghost"
                onClick={() => cancelChalMut.mutate({ id: c.id, cancelled: !c.cancelled })}
              >
                {c.cancelled ? "Reopen" : "Cancel"}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
