import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, FileText, Bookmark, Download } from "lucide-react";
import { api } from "@/services/api";
import { libraryApi } from "@/services/library-api";
import { downloadNoteAsPdf } from "@/lib/note-pdf";
import { savedQuery } from "@/lib/onus";
import { refreshOfflineCache } from "@/lib/offline-store";
import { categoryLabel } from "@/types/library";
import { Tabs } from "../layout/tabs";
import { Markdown } from "../tutor";
import { SourceCard } from "../tutor/source-card";
import { appendTranscript, VoiceMicButton } from "../ui/voice-input";

type Tab = "notes" | "bookmarks" | "library" | "offline";
export function SavedLibrary() {
  const [tab, setTab] = useState<Tab>("notes");
  const client = useQueryClient();
  const lib = useQuery(savedQuery);
  const vaultSaved = useQuery({ queryKey: ["library-saved"], queryFn: libraryApi.getSavedMaterials });
  const vaultMaterials = useQuery({
    queryKey: ["library-materials"],
    queryFn: () => libraryApi.getMaterials(),
  });
  const vaultUnits = useQuery({ queryKey: ["library-units"], queryFn: libraryApi.getAcademicUnits });
  const unsave = useMutation({
    mutationFn: libraryApi.removeSavedMaterial,
    onSuccess: async (data) => {
      client.setQueryData(["library-saved"], data);
      await client.invalidateQueries({ queryKey: ["library-saved"] });
    },
  });
  const refresh = () => client.invalidateQueries({ queryKey: ["saved"] });
  const add = useMutation({ mutationFn: ({ t, b }: { t: string; b: string }) => api.addNote(t, b), onSuccess: refresh });
  const del = useMutation({ mutationFn: api.deleteNote, onSuccess: refresh });
  const drop = useMutation({ mutationFn: api.removeOfflinePack, onSuccess: refresh });
  const [target, setTarget] = useState("muruatetu");
  const [body, setBody] = useState("");
  const d = lib.data;
  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    let cancelled = false;
    void (async () => {
      try {
        const [serverBriefs, library] = await Promise.all([api.getBriefs(), api.getSavedLibrary()]);
        if (cancelled) return;
        await refreshOfflineCache(serverBriefs, library);
      } catch {
        // Offline: keep the cached copy as it is.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <div>
      <Tabs<Tab> label="Saved library" active={tab} onChange={setTab} tabs={[{ id: "notes", label: `Notes (${d?.notes.length ?? 0})` }, { id: "bookmarks", label: `Bookmarks (${d?.bookmarks.length ?? 0})` }, { id: "library", label: `Academic Library (${vaultSaved.data?.length ?? 0})` }, { id: "offline", label: `Offline (${(d?.packs.length ?? 0) + (d?.offlineSources.length ?? 0)})` }]} />
      <div className="tab-body">
        {lib.isLoading && <p className="micro">Loading…</p>}
        {lib.isError && <p role="alert" className="form-error">{lib.error.message}</p>}
        {tab === "notes" && (
          <>
            <form className="note-form" onSubmit={(e) => { e.preventDefault(); add.mutate({ t: target, b: body }, { onSuccess: () => setBody("") }); }}>
              <label>Attach to<select value={target} onChange={(e) => setTarget(e.target.value)}>
                {[["muruatetu", "Muruatetu [2017]"], ["giella", "Giella v Cassman Brown"], ["carlill", "Carlill v Carbolic Smoke Ball"], ["dunlop", "Dunlop v Selfridge"], ["art50", "Constitution, Art. 50"], ["cap23", "Law of Contract Act, s.2(1)"], ["evidence-s107", "Evidence Act, s.107"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></label>
              <label>
                Your note
                <div className="voice-field">
                  <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What do you want to remember?" />
                  <VoiceMicButton
                    disabled={add.isPending}
                    label="Dictate note"
                    value={body}
                    onChange={setBody}
                    onTranscript={(spoken) => setBody((prev) => appendTranscript(prev, spoken))}
                  />
                </div>
              </label>
              <button className="ink-button" disabled={add.isPending || !body.trim()}>Save note</button>
              {add.isError && <p role="alert" className="form-error">{add.error.message}</p>}
            </form>
            {!d?.notes.length && <p className="muted">No notes yet. Attach a note to a case or statute above.</p>}
            {d?.notes.map((n) => (
              <article className="note-card" key={n.id}>
                <span className="micro">{n.targetLabel.toUpperCase()} · {n.createdAt.slice(0, 10)}</span>
                <div className="note-body"><Markdown text={n.body} /></div>
                <div className="note-card-actions">
                  <button
                    className="icon-button"
                    aria-label="Download note as PDF"
                    title="Download PDF"
                    onClick={() => downloadNoteAsPdf(n)}
                  >
                    <Download size={15} />
                  </button>
                  <button className="icon-button" aria-label="Delete note" title="Delete note" onClick={() => del.mutate(n.id)}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            ))}
          </>
        )}
        {tab === "bookmarks" && (d?.bookmarks.length ? d.bookmarks.map((s) => <SourceCard key={s.id} source={s} />) : <p className="muted">No bookmarks yet. Use Bookmark on any source card.</p>)}
        {tab === "library" && (
          <>
            {unsave.isError && <p role="alert" className="form-error">{unsave.error.message}</p>}
            {!vaultSaved.data?.length && (
              <p className="muted">
                No Academic Library documents saved. Use Save on any document in the <Link to="/app/library" search={{ tab: "browse", unit: "", q: "" }}>Academic Library</Link>.
              </p>
            )}
            {vaultSaved.data?.map((entry) => {
              const material = vaultMaterials.data?.find((m) => m.id === entry.materialId);
              if (!material) return null;
              const unit = vaultUnits.data?.find((u) => u.id === material.unitId);
              return (
                <article className="note-card" key={entry.materialId}>
                  <span className="micro">PDF · {categoryLabel(material.category).toUpperCase()}</span>
                  <p>
                    <Bookmark size={13} aria-hidden="true" />{" "}
                    <Link to="/app/library/material/$materialId" params={{ materialId: material.id }}>{material.title}</Link>
                  </p>
                  <p className="micro"><FileText size={12} aria-hidden="true" /> {unit?.name ?? material.unitId} · saved {entry.savedAt.slice(0, 10)}</p>
                  <button className="icon-button" aria-label={`Remove ${material.title} from saved materials`} onClick={() => unsave.mutate(entry.materialId)}><Trash2 size={15} /></button>
                </article>
              );
            })}
          </>
        )}
        {tab === "offline" && (
          <>
            {!d?.packs.length && !d?.offlineItems?.length && !d?.offlineSources.length && (
              <p className="muted">No offline sources or packs yet. Use “Save Offline” on any source card or “Download Offline Pack” in Case Briefs &amp; Graph.</p>
            )}
            {d?.packs.map((p) => (
              <article className="note-card" key={p.unitId}>
                <span className="micro">SAVED {p.savedAt.slice(0, 10)}</span>
                <p>{p.name}: {p.briefCount} briefs · {p.sizeKb} KB cached</p>
                <button className="icon-button" aria-label={`Remove ${p.name} pack`} onClick={() => drop.mutate(p.unitId)}><Trash2 size={15} /></button>
              </article>
            ))}
            {!!d?.offlineItems?.length && d.offlineItems.map((s) => <SourceCard key={s.id} source={s} />)}
            {!d?.offlineItems?.length && !!d?.offlineSources.length && (
              <p className="micro">{d.offlineSources.length} individual sources marked “Save Offline”.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
