import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  BookOpen,
  CheckCircle2,
  Flag,
  Lightbulb,
  MessageSquarePlus,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { api } from "@/services/api";
import { Modal } from "@/components/common";
import { VoiceMicButton } from "@/components/ui/voice-input";
import { useGroupPickers } from "@/components/groups/source-options";
import { formatEatTime } from "@/lib/time";
import type {
  ConnectPost,
  ConnectPostKind,
  ConnectProfile,
  ConnectReportReason,
  ConnectRoom,
  ConnectRoomType,
} from "@/types/api";

const ROOM_FILTERS: { id: ConnectRoomType | "all"; label: string }[] = [
  { id: "all", label: "All Rooms" },
  { id: "unit", label: "Units" },
  { id: "campus", label: "Campuses" },
  { id: "region", label: "Regions" },
];

export function ConnectRoomsPanel({ profile }: { profile: ConnectProfile }) {
  const client = useQueryClient();
  const pickers = useGroupPickers();
  const [filter, setFilter] = useState<ConnectRoomType | "all">("all");
  const [activeRoomId, setActiveRoomId] = useState<string>("");
  const [kind, setKind] = useState<ConnectPostKind>("question");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [notice, setNotice] = useState("");
  const [err, setErr] = useState("");
  const [reportTarget, setReportTarget] = useState<ConnectPost | null>(null);
  const [reportReason, setReportReason] = useState<ConnectReportReason>("spam_contact");
  const [reportNotes, setReportNotes] = useState("");

  const roomsQuery = useQuery({
    queryKey: ["connect", "rooms", filter],
    queryFn: () => api.listConnectRooms(filter),
  });

  const rooms = roomsQuery.data ?? [];
  const selectedRoom: ConnectRoom | undefined =
    rooms.find((r) => r.id === activeRoomId) ?? rooms[0];

  const postsQuery = useQuery({
    queryKey: ["connect", "posts", selectedRoom?.id],
    queryFn: () => api.listConnectPosts(selectedRoom!.id),
    enabled: Boolean(selectedRoom?.id),
  });

  const joinMut = useMutation({
    mutationFn: (room: ConnectRoom) =>
      room.joined ? api.leaveConnectRoom(room.id) : api.joinConnectRoom(room.id),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["connect", "rooms"] });
    },
  });

  const postMut = useMutation({
    mutationFn: (roomId: string) =>
      api.createConnectPost(roomId, {
        kind,
        ...(title.trim() ? { title: title.trim() } : {}),
        body: body.trim(),
        ...(sourceId ? { sourceId } : {}),
      }),
    onSuccess: async (res) => {
      setErr("");
      setTitle("");
      setBody("");
      setSourceId("");
      setNotice(
        res.strippedContactCount > 0
          ? "Post published. Links or contact details were automatically removed for safety."
          : "Post published.",
      );
      await client.invalidateQueries({ queryKey: ["connect", "posts", selectedRoom?.id] });
      await client.invalidateQueries({ queryKey: ["connect", "rooms"] });
    },
    onError: (e) => {
      setNotice("");
      setErr(e instanceof Error ? e.message : "Could not publish post.");
    },
  });

  const reactMut = useMutation({
    mutationFn: ({ postId, reaction }: { postId: string; reaction: "helpful" | "insightful" }) =>
      api.reactConnectPost(postId, reaction),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["connect", "posts", selectedRoom?.id] });
    },
    onError: (e) => setErr(e instanceof Error ? e.message : "Could not record reaction."),
  });

  const deleteMut = useMutation({
    mutationFn: (postId: string) => api.deleteConnectPost(postId),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["connect", "posts", selectedRoom?.id] });
    },
  });

  const blockMut = useMutation({
    mutationFn: (userId: string) => api.blockConnectUser(userId),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["connect", "posts", selectedRoom?.id] });
      await client.invalidateQueries({ queryKey: ["connect", "blocks"] });
    },
  });

  const reportMut = useMutation({
    mutationFn: () =>
      api.createConnectReport({
        targetType: "post",
        targetId: reportTarget!.id,
        reason: reportReason,
        notes: reportNotes.trim(),
      }),
    onSuccess: () => {
      setReportTarget(null);
      setReportNotes("");
      setNotice("Report submitted to moderators.");
    },
  });

  function submitPost(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRoom) return;
    postMut.mutate(selectedRoom.id);
  }

  return (
    <div className="connect-rooms-layout">
      <aside className="connect-rooms-rail card">
        <div className="segmented tabs" role="tablist" aria-label="Room categories">
          {ROOM_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              className={filter === f.id ? "selected" : ""}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="connect-room-list">
          {rooms.map((r) => (
            <div
              key={r.id}
              className={`connect-room-item ${selectedRoom?.id === r.id ? "active" : ""}`}
            >
              <button
                type="button"
                className="connect-room-select"
                onClick={() => setActiveRoomId(r.id)}
              >
                <span className="connect-room-name">{r.name}</span>
                <span className="muted">
                  {r.roomType.toUpperCase()} · {r.memberCount} members · {r.postCount} posts
                </span>
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => joinMut.mutate(r)}
                disabled={joinMut.isPending}
              >
                {r.joined ? "Joined" : "Join"}
              </button>
            </div>
          ))}
        </div>
      </aside>

      <section className="connect-feed-col">
        {selectedRoom ? (
          <>
            <div className="card connect-room-header">
              <div>
                <h2>{selectedRoom.name}</h2>
                <p className="muted">{selectedRoom.description}</p>
              </div>
              <button
                type="button"
                className={selectedRoom.joined ? "ghost" : "primary"}
                onClick={() => joinMut.mutate(selectedRoom)}
                disabled={joinMut.isPending}
              >
                {selectedRoom.joined ? "Leave room" : "Join room"}
              </button>
            </div>

            {profile.verified ? (
              <form className="card connect-composer" onSubmit={submitPost}>
                <div className="connect-composer-top">
                  <select
                    aria-label="Post kind"
                    value={kind}
                    onChange={(e) => setKind(e.target.value as ConnectPostKind)}
                  >
                    <option value="question">Question</option>
                    <option value="discussion">Discussion</option>
                    <option value="resource">Study Tip</option>
                  </select>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Optional headline..."
                    maxLength={180}
                  />
                </div>
                <div className="voice-field">
                  <textarea
                    rows={3}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Share a legal question, case insight, or study note (no links or phone numbers)..."
                    minLength={5}
                    maxLength={4000}
                    required
                  />
                  <VoiceMicButton
                    value={body}
                    onChange={setBody}
                    onTranscript={(t) => setBody((b) => (b ? `${b} ${t}` : t))}
                  />
                </div>
                <div className="connect-composer-foot">
                  <select
                    aria-label="Cite verified Onus source"
                    value={sourceId}
                    onChange={(e) => setSourceId(e.target.value)}
                  >
                    <option value="">Cite verified Onus authority (optional)</option>
                    {pickers.sources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className="primary" disabled={postMut.isPending}>
                    <MessageSquarePlus size={16} />
                    {postMut.isPending ? "Posting..." : "Post"}
                  </button>
                </div>
                {notice && <p className="status-note">{notice}</p>}
                {err && <p className="error-text">{err}</p>}
              </form>
            ) : (
              <div className="card">
                <p className="muted">
                  You can read discussions now. Verify your Kenyan law school email on the{" "}
                  <strong>Profile</strong> tab to post or react.
                </p>
              </div>
            )}

            <div className="connect-posts">
              {(postsQuery.data ?? []).map((p) => (
                <article key={p.id} className="card connect-post">
                  <div className="connect-post-meta">
                    <div className="connect-author">
                      <strong>@{p.authorHandle}</strong>
                      {p.authorRealName && <span className="muted">({p.authorRealName})</span>}
                      {p.authorVerified && (
                        <span className="status-badge verified">
                          <CheckCircle2 size={12} /> {p.authorInstitution ?? "Verified"}
                        </span>
                      )}
                      {p.authorStudyLevel && (
                        <span className="neutral-badge">
                          {p.authorStudyLevel.replace("_", " ")}
                        </span>
                      )}
                    </div>
                    <span className="muted">
                      {p.kind} · {formatEatTime(p.createdAt)}
                    </span>
                  </div>

                  {p.title && <h3>{p.title}</h3>}
                  <p className="connect-post-body">{p.body}</p>

                  {p.sourceLabel && (
                    <div className="connect-source-pill">
                      <BookOpen size={14} /> {p.sourceLabel}
                    </div>
                  )}

                  <div className="connect-post-actions">
                    <button
                      type="button"
                      className={`ghost ${p.myReactions.includes("helpful") ? "selected" : ""}`}
                      disabled={p.authorId === "me" || !profile.verified}
                      title={
                        p.authorId === "me"
                          ? "You cannot react to your own post"
                          : !profile.verified
                            ? "Verify your campus email to react"
                            : "Mark as helpful"
                      }
                      onClick={() => reactMut.mutate({ postId: p.id, reaction: "helpful" })}
                    >
                      <ThumbsUp size={14} /> Helpful ({p.helpfulCount})
                    </button>
                    <button
                      type="button"
                      className={`ghost ${p.myReactions.includes("insightful") ? "selected" : ""}`}
                      disabled={p.authorId === "me" || !profile.verified}
                      title={
                        p.authorId === "me"
                          ? "You cannot react to your own post"
                          : !profile.verified
                            ? "Verify your campus email to react"
                            : "Mark as insightful"
                      }
                      onClick={() => reactMut.mutate({ postId: p.id, reaction: "insightful" })}
                    >
                      <Lightbulb size={14} /> Insightful ({p.insightfulCount})
                    </button>
                    <span className="connect-spacer" />
                    {p.authorId !== "me" && (
                      <>
                        <button
                          type="button"
                          className="ghost"
                          title="Report post"
                          onClick={() => setReportTarget(p)}
                        >
                          <Flag size={14} /> Report
                        </button>
                        <button
                          type="button"
                          className="ghost"
                          title="Block user"
                          onClick={() => blockMut.mutate(p.authorId)}
                        >
                          <Ban size={14} /> Block
                        </button>
                      </>
                    )}
                    {(p.authorId === "me" || profile.isModerator) && (
                      <button
                        type="button"
                        className="ghost"
                        title="Delete post"
                        onClick={() => deleteMut.mutate(p.id)}
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    )}
                  </div>
                </article>
              ))}
              {!postsQuery.isLoading && !(postsQuery.data ?? []).length && (
                <div className="card">
                  <p className="muted">No posts in this room yet. Start the discussion above.</p>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="card">
            <p className="muted">Select a room to view discussions.</p>
          </div>
        )}
      </section>

      {reportTarget && (
        <Modal title="Report post" onClose={() => setReportTarget(null)}>
          <form
            className="connect-form"
            onSubmit={(e) => {
              e.preventDefault();
              reportMut.mutate();
            }}
          >
            <label className="field">
              <span>Reason</span>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as ConnectReportReason)}
              >
                <option value="spam_contact">Shared external links / contact info</option>
                <option value="harassment">Harassment or abuse</option>
                <option value="misinformation">Misstated law / fake citation</option>
                <option value="off_topic">Off-topic</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="field">
              <span>Notes for moderators</span>
              <textarea
                rows={3}
                value={reportNotes}
                onChange={(e) => setReportNotes(e.target.value)}
                maxLength={500}
              />
            </label>
            <div className="connect-actions">
              <button type="button" className="ghost" onClick={() => setReportTarget(null)}>
                Cancel
              </button>
              <button type="submit" className="primary" disabled={reportMut.isPending}>
                Submit report
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
