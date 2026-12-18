import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { api } from "@/services/api";
import type { StudyGroup } from "@/types/api";
import { Modal } from "@/components/common";
import { useGroupPickers } from "./source-options";
import { formatEatTime } from "@/lib/time";
import { GroupDeck } from "./group-deck";
import { GroupMootSection } from "./group-moot";
import { appendTranscript, VoiceMicButton } from "../ui/voice-input";

export function GroupWorkspace({ group }: { group: StudyGroup }) {
  const client = useQueryClient();
  const pickers = useGroupPickers();
  const done = () => client.invalidateQueries({ queryKey: ["groups"] });
  const toggle = useMutation({ mutationFn: (rid: string) => api.toggleGroupReading(group.id, rid), onSuccess: done });
  const addReading = useMutation({ mutationFn: (t: string) => api.addGroupReading(group.id, t), onSuccess: done });
  const note = useMutation({ mutationFn: (v: { text: string; brief?: string }) => api.addGroupNote(group.id, v.text, v.brief), onSuccess: done });
  const post = useMutation({ mutationFn: (v: { text: string; src?: string }) => api.postGroupMessage(group.id, v.text, v.src), onSuccess: done });
  const leave = useMutation({ mutationFn: () => api.leaveGroup(group.id), onSuccess: done });
  const remove = useMutation({ mutationFn: () => api.deleteGroup(group.id), onSuccess: done });
  const transfer = useMutation({ mutationFn: (memberId: string) => api.transferGroupOwner(group.id, memberId), onSuccess: () => { setNewOwner(""); done(); } });
  const [reading, setReading] = useState("");
  const [noteText, setNoteText] = useState("");
  const [noteBrief, setNoteBrief] = useState("");
  const [msg, setMsg] = useState("");
  const [src, setSrc] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState<null | "leave" | "delete">(null);
  const [newOwner, setNewOwner] = useState("");
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const isOwner = group.members.find((m) => m.id === "me")?.role === "owner";
  const others = group.members.filter((m) => m.id !== "me");
  const mustTransferBeforeLeaving = isOwner && others.length > 0;
  const err = toggle.error ?? addReading.error ?? note.error ?? post.error ?? leave.error ?? remove.error ?? transfer.error;
  return (
    <section className="group-workspace" aria-label={group.name}>
      <header>
        <div>
          <h2>{group.name}</h2>
          <span className="micro">{group.members.length} MEMBERS · {pickers.unitName(group.unitId).toUpperCase()}</span>
        </div>
        <button className="ghost" onClick={async () => { try { await navigator.clipboard.writeText(group.inviteCode); setCopied(true); } catch { setCopied(false); } }}>
          {copied ? <Check size={15} /> : <Copy size={15} />} Invite code: <span className="mono">{group.inviteCode}</span>
        </button>
      </header>
      <div className="member-row">{group.members.map((m) => <span key={m.id} className="neutral-badge">{m.name}{m.role === "owner" ? " · owner" : ""}</span>)}</div>
      <div className="group-actions inline-form">
        <button className="ghost" type="button" onClick={() => setConfirming("leave")}>Leave group</button>
        {isOwner && <button className="ghost" type="button" onClick={() => setConfirming("delete")}>Delete group</button>}
        {isOwner && others.length > 0 && (
          <>
            <select aria-label="New owner" value={newOwner} onChange={(e) => setNewOwner(e.target.value)}>
              <option value="">Choose a new owner</option>
              {others.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <button className="ghost" type="button" disabled={!newOwner || transfer.isPending} onClick={() => transfer.mutate(newOwner)}>Transfer ownership</button>
          </>
        )}
      </div>
      {confirming && (
        <Modal
          title={confirming === "delete" ? "Delete this study group?" : "Leave this study group?"}
          onClose={() => setConfirming(null)}
        >
          <p>
            {confirming === "delete"
              ? "This removes the group for every member. This cannot be undone."
              : isOwner && others.length > 0
                ? "Transfer ownership to another member before you leave."
                : "You will lose access to this group until you join again with the invite code."}
          </p>
          <div className="answer-actions">
            <button className="ghost" type="button" onClick={() => setConfirming(null)}>Cancel</button>
            {confirming === "delete" ? (
              <button
                className="ink-button"
                type="button"
                disabled={remove.isPending}
                onClick={() => remove.mutate(undefined, { onSuccess: () => setConfirming(null) })}
              >
                {remove.isPending ? "Deleting…" : "Delete group"}
              </button>
            ) : (
              <button
                className="ink-button"
                type="button"
                disabled={leave.isPending || mustTransferBeforeLeaving}
                onClick={() => leave.mutate(undefined, { onSuccess: () => setConfirming(null) })}
              >
                {leave.isPending ? "Leaving…" : "Leave group"}
              </button>
            )}
          </div>
          {(leave.error ?? remove.error) && (
            <p role="alert" className="form-error">{(leave.error ?? remove.error)?.message}</p>
          )}
        </Modal>
      )}
      <h3>Shared reading checklist</h3>
      <ul className="checklist">
        {group.reading.map((r) => (
          <li key={r.id}>
            <label><input type="checkbox" disabled={toggle.isPending} checked={r.doneBy.includes("me")} onChange={() => toggle.mutate(r.id)} /> {r.title}</label>
            <span className="micro">{r.doneBy.length}/{group.members.length} done</span>
          </li>
        ))}
        {!group.reading.length && <li className="muted">No readings yet.</li>}
      </ul>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); addReading.mutate(reading, { onSuccess: () => setReading("") }); }}>
        <input aria-label="Add a reading" value={reading} onChange={(e) => setReading(e.target.value)} placeholder="Add a reading to the checklist" />
        <button className="ghost" disabled={addReading.isPending || !reading.trim()}>{addReading.isPending ? "Adding…" : "Add"}</button>
      </form>
      <h3>Shared briefs &amp; annotated notes</h3>
      <div className="reading-chips">
        {group.sharedBriefIds.map((id) => (
          <Link key={id} className="chip-button" to="/app/briefs" search={{ tab: "briefs", unit: "all", q: "", case: id, node: "" }}>{pickers.labelFor(id)}</Link>
        ))}
      </div>
      {group.notes.map((n) => (
        <article className="note-card" key={n.id}>
          <span className="micro">
            {n.author.toUpperCase()}
            {n.briefId ? (
              <>
                {" · "}
                <Link to="/app/briefs" search={{ tab: "briefs", unit: "all", q: "", case: n.briefId, node: "" }}>{pickers.labelFor(n.briefId)}</Link>
              </>
            ) : ""}
          </span>
          <p>{n.text}</p>
        </article>
      ))}
      <form className="note-form" onSubmit={(e) => { e.preventDefault(); note.mutate({ text: noteText, ...(noteBrief ? { brief: noteBrief } : {}) }, { onSuccess: () => setNoteText("") }); }}>
        <label>Annotate a brief
          <select aria-label="Annotate a brief" value={noteBrief} onChange={(e) => setNoteBrief(e.target.value)}>
            <option value="">No brief</option>
            {pickers.briefs.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <label>
          Note
          <div className="voice-field">
            <textarea rows={2} value={noteText} onChange={(e) => setNoteText(e.target.value)} />
            <VoiceMicButton
              disabled={note.isPending}
              label="Dictate group note"
              value={noteText}
              onChange={setNoteText}
              onTranscript={(spoken) => setNoteText((prev) => appendTranscript(prev, spoken))}
            />
          </div>
        </label>
        <button className="ghost" disabled={note.isPending || !noteText.trim()}>{note.isPending ? "Sharing…" : "Share note"}</button>
      </form>
      <GroupDeck group={group} />
      <GroupMootSection group={group} />
      <h3>Group study discussion</h3>
      <div className="thread">
        {group.messages.map((m) => (
          <div key={m.id} className="thread-msg">
            <span className="micro">{m.author.toUpperCase()} · {formatEatTime(m.createdAt)}</span>
            {m.text && <p>{m.text}</p>}
            {m.sourceId && <AttachedSource id={m.sourceId} label={pickers.labelFor(m.sourceId)} />}
          </div>
        ))}
        {!group.messages.length && <p className="muted">Start the discussion. Attach a verified source card to back up a point.</p>}
      </div>
      <form className="note-form" onSubmit={(e) => { e.preventDefault(); post.mutate({ text: msg, ...(src ? { src } : {}) }, { onSuccess: () => { setMsg(""); setSrc(""); } }); }}>
        <label>
          Message
          <div className="voice-field">
            <textarea rows={2} value={msg} onChange={(e) => setMsg(e.target.value)} />
            <VoiceMicButton
              disabled={post.isPending}
              label="Dictate group message"
              value={msg}
              onChange={setMsg}
              onTranscript={(spoken) => setMsg((prev) => appendTranscript(prev, spoken))}
            />
          </div>
        </label>
        <label>Attach a verified source card
          <select aria-label="Attach a verified source card" value={src} onChange={(e) => setSrc(e.target.value)}>
            <option value="">None</option>
            {pickers.sources.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <button className="ink-button" disabled={post.isPending || (!msg.trim() && !src)}>Post to group</button>
      </form>
      {err && <p role="alert" className="form-error">{err.message}</p>}
    </section>
  );
}
function AttachedSource({ id, label }: { id: string; label: string }) {
  return (
    <div className="attached-source">
      <span className="verified-badge">VERIFIED SOURCE</span>{" "}
      <Link to="/app/briefs" search={{ tab: "graph", unit: "all", q: "", case: "", node: id }}>{label}</Link>
    </div>
  );
}
