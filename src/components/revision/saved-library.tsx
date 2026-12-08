import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { api } from "@/services/api";
import { savedQuery } from "@/lib/onus";
import { Tabs } from "../layout/tabs";
import { SourceCard } from "../tutor/source-card";

type Tab = "notes" | "bookmarks" | "offline";
export function SavedLibrary() {
  const [tab, setTab] = useState<Tab>("notes");
  const lib = useQuery(savedQuery);
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["saved"] });
  const add = useMutation({ mutationFn: ({ t, b }: { t: string; b: string }) => api.addNote(t, b), onSuccess: refresh });
  const del = useMutation({ mutationFn: api.deleteNote, onSuccess: refresh });
  const drop = useMutation({ mutationFn: api.removeOfflinePack, onSuccess: refresh });
  const [target, setTarget] = useState("muruatetu");
  const [body, setBody] = useState("");
  const d = lib.data;
  return (
    <div>
      <Tabs<Tab> label="Saved library" active={tab} onChange={setTab} tabs={[{ id: "notes", label: `Notes (${d?.notes.length ?? 0})` }, { id: "bookmarks", label: `Bookmarks (${d?.bookmarks.length ?? 0})` }, { id: "offline", label: `Offline packs (${d?.packs.length ?? 0})` }]} />
      <div className="tab-body">
        {lib.isLoading && <p className="micro">Loading…</p>}
        {lib.isError && <p role="alert" className="form-error">{lib.error.message}</p>}
        {tab === "notes" && (
          <>
            <form className="note-form" onSubmit={(e) => { e.preventDefault(); add.mutate({ t: target, b: body }, { onSuccess: () => setBody("") }); }}>
              <label>Attach to<select value={target} onChange={(e) => setTarget(e.target.value)}>
                {[["muruatetu", "Muruatetu [2017]"], ["giella", "Giella v Cassman Brown"], ["carlill", "Carlill v Carbolic Smoke Ball"], ["dunlop", "Dunlop v Selfridge"], ["art50", "Constitution, Art. 50"], ["cap23", "Law of Contract Act, s.2(1)"], ["evidence-s107", "Evidence Act, s.107"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></label>
              <label>Your note<textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What do you want to remember?" /></label>
              <button className="ink-button" disabled={add.isPending || !body.trim()}>Save note</button>
              {add.isError && <p role="alert" className="form-error">{add.error.message}</p>}
            </form>
            {!d?.notes.length && <p className="muted">No notes yet. Attach a note to a case or statute above.</p>}
            {d?.notes.map((n) => (
              <article className="note-card" key={n.id}>
                <span className="micro">{n.targetLabel.toUpperCase()} · {n.createdAt.slice(0, 10)}</span>
                <p>{n.body}</p>
                <button className="icon-button" aria-label="Delete note" onClick={() => del.mutate(n.id)}><Trash2 size={15} /></button>
              </article>
            ))}
          </>
        )}
        {tab === "bookmarks" && (d?.bookmarks.length ? d.bookmarks.map((s) => <SourceCard key={s.id} source={s} />) : <p className="muted">No bookmarks yet. Use Bookmark on any source card.</p>)}
        {tab === "offline" && (
          <>
            {!d?.packs.length && <p className="muted">No offline packs. Use “Download Offline Pack” in Case Briefs &amp; Graph.</p>}
            {d?.packs.map((p) => (
              <article className="note-card" key={p.unitId}>
                <span className="micro">SAVED {p.savedAt.slice(0, 10)}</span>
                <p>{p.name}: {p.briefCount} briefs · {p.sizeKb} KB cached in this browser</p>
                <button className="icon-button" aria-label={`Remove ${p.name} pack`} onClick={() => drop.mutate(p.unitId)}><Trash2 size={15} /></button>
              </article>
            ))}
            {!!d?.offlineSources.length && <p className="micro">{d.offlineSources.length} individual sources marked “Save Offline”.</p>}
          </>
        )}
      </div>
    </div>
  );
}
