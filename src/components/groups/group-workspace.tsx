import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { api } from "@/services/api";
import type { StudyGroup } from "@/types/api";
import { sourceLookup, useGroupPickers } from "./source-options";
import { GroupDeck } from "./group-deck";
import { GroupMootSection } from "./group-moot";

export function GroupWorkspace({ group }: { group: StudyGroup }) {
  const client = useQueryClient();
  const pickers = useGroupPickers();
  const done = () => client.invalidateQueries({ queryKey: ["groups"] });
  const toggle = useMutation({ mutationFn: (rid: string) => api.toggleGroupReading(group.id, rid), onSuccess: done });
  const addReading = useMutation({ mutationFn: (t: string) => api.addGroupReading(group.id, t), onSuccess: done });
  const note = useMutation({ mutationFn: (v: { text: string; brief?: string }) => api.addGroupNote(group.id, v.text, v.brief), onSuccess: done });
  const post = useMutation({ mutationFn: (v: { text: string; src?: string }) => api.postGroupMessage(group.id, v.text, v.src), onSuccess: done });
  const [reading, setReading] = useState("");
  const [noteText, setNoteText] = useState("");
  const [noteBrief, setNoteBrief] = useState("");
  const [msg, setMsg] = useState("");
  const [src, setSrc] = useState("");
  const [copied, setCopied] = useState(false);
  const err = toggle.error ?? addReading.error ?? note.error ?? post.error;
  return (
    <section className="group-workspace" aria-label={group.name}>
      <header>
        <div>
          <h2>{group.name}</h2>
          <span className="micro">{group.members.length} MEMBERS · {group.unitId.toUpperCase()}</span>
        </div>
        <button className="ghost" onClick={async () => { try { await navigator.clipboard.writeText(group.inviteCode); setCopied(true); } catch { setCopied(false); } }}>
          {copied ? <Check size={15} /> : <Copy size={15} />} Invite code: <span className="mono">{group.inviteCode}</span>
        </button>
      </header>
      <div className="member-row">{group.members.map((m) => <span key={m.id} className="neutral-badge">{m.name}{m.role === "owner" ? " · owner" : ""}</span>)}</div>
      <h3>Shared reading checklist</h3>
      <ul className="checklist">
        {group.reading.map((r) => (
          <li key={r.id}>
            <label><input type="checkbox" checked={r.doneBy.includes("me")} onChange={() => toggle.mutate(r.id)} /> {r.title}</label>
            <span className="micro">{r.doneBy.length}/{group.members.length} done</span>
          </li>
        ))}
        {!group.reading.length && <li className="muted">No readings yet.</li>}
      </ul>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); addReading.mutate(reading, { onSuccess: () => setReading("") }); }}>
        <input aria-label="Add a reading" value={reading} onChange={(e) => setReading(e.target.value)} placeholder="Add a reading to the checklist" />
        <button className="ghost" disabled={!reading.trim()}>Add</button>
      </form>
      <h3>Shared briefs &amp; annotated notes</h3>
      <div className="reading-chips">
        {group.sharedBriefIds.map((id) => (
          <Link key={id} className="chip-button" to="/app/briefs" search={{ tab: "briefs", unit: "all", q: "", case: id, node: "" }}>{sourceLookup(id)}</Link>
        ))}
      </div>
      {group.notes.map((n) => (
        <article className="note-card" key={n.id}>
          <span className="micro">
            {n.author.toUpperCase()}
            {n.briefId ? (
              <>
                {" · "}
                <Link to="/app/briefs" search={{ tab: "briefs", unit: "all", q: "", case: n.briefId, node: "" }}>{sourceLookup(n.briefId)}</Link>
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
        <label>Note<textarea rows={2} value={noteText} onChange={(e) => setNoteText(e.target.value)} /></label>
        <button className="ghost" disabled={!noteText.trim()}>Share note</button>
      </form>
      <GroupDeck group={group} />
      <GroupMootSection group={group} />
      <h3>Group study discussion</h3>
      <div className="thread">
        {group.messages.map((m) => (
          <div key={m.id} className="thread-msg">
            <span className="micro">{m.author.toUpperCase()} · {m.createdAt.slice(11, 16)}</span>
            {m.text && <p>{m.text}</p>}
            {m.sourceId && <AttachedSource id={m.sourceId} />}
          </div>
        ))}
        {!group.messages.length && <p className="muted">Start the discussion. Attach a verified source card to back up a point.</p>}
      </div>
      <form className="note-form" onSubmit={(e) => { e.preventDefault(); post.mutate({ text: msg, ...(src ? { src } : {}) }, { onSuccess: () => { setMsg(""); setSrc(""); } }); }}>
        <label>Message<textarea rows={2} value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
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
function AttachedSource({ id }: { id: string }) {
  return (
    <div className="attached-source">
      <span className="verified-badge">VERIFIED SOURCE</span>{" "}
      <Link to="/app/briefs" search={{ tab: "graph", unit: "all", q: "", case: "", node: id }}>{sourceLookup(id)}</Link>
    </div>
  );
}
