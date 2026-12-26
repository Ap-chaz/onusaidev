import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "@/services/api";
import type { FlashcardRating } from "@/types/api";
import { Modal } from "../common";

const RATINGS: { id: FlashcardRating; label: string }[] = [
  { id: "again", label: "Again" }, { id: "hard", label: "Hard" }, { id: "good", label: "Good" }, { id: "easy", label: "Easy" },
];
const gap = (days?: number) => (days === undefined ? "" : days === 0 ? " <10m" : ` ${days}d`);
export function Flashcards() {
  const cards = useQuery({ queryKey: ["flashcards"], queryFn: api.getFlashcards });
  const [flipped, setFlipped] = useState(false);
  const [adding, setAdding] = useState(false);
  const client = useQueryClient();
  const refresh = () => { client.invalidateQueries({ queryKey: ["flashcards"] }); client.invalidateQueries({ queryKey: ["progress"] }); };
  const rate = useMutation({ mutationFn: ({ id, r }: { id: string; r: FlashcardRating }) => api.rateFlashcard(id, r), onSuccess: () => { setFlipped(false); refresh(); } });
  const create = useMutation({ mutationFn: api.createFlashcard, onSuccess: () => { setAdding(false); refresh(); } });
  const now = Date.now();
  const due = (cards.data ?? []).filter((c) => !c.queued && new Date(c.dueAt).getTime() <= now);
  const queuedCount = (cards.data ?? []).filter((c) => c.queued).length;
  const card = due[0];
  return (
    <div className="flash">
      <div className="flash-head">
        <span className="micro">{due.length} DUE · {cards.data?.length ?? 0} IN DECK{queuedCount ? ` · ${queuedCount} MORE NEW CARDS COMING DAILY` : ""}</span>
        <button className="ghost" onClick={() => setAdding(true)}><Plus size={15} /> Create custom card</button>
      </div>
      {cards.isLoading && <p className="micro">Loading deck…</p>}
      {cards.isError && <p role="alert" className="form-error">{cards.error.message}</p>}
      {cards.data && !card && <div className="empty-state"><h2>All caught up</h2><p>No cards are due. Come back later, or create a card from a brief or tutor answer.</p></div>}
      {card && (
        <>
          <button className={`flash-card ${flipped ? "flipped" : ""}`} aria-label={flipped ? "Show front" : "Flip card"} onClick={() => setFlipped(!flipped)}>
            {!flipped ? (
              <>
                <span className="micro">{card.unitId.toUpperCase()} · TAP TO FLIP</span>
                <h2>{card.front}</h2>
                <p className="muted">What is the principle or ratio?</p>
              </>
            ) : (
              <>
                <span className="micro">RATIO · SECTION · CITATION</span>
                <p>{card.back.ratio}</p>
                {card.back.section && <p className="mono">{card.back.section}</p>}
                <p className="mono muted">{card.back.citation}</p>
              </>
            )}
          </button>
          <div className="rating-row" aria-label="Rate your recall">
            {RATINGS.map((r) => (
              <button key={r.id} className="ghost" disabled={!flipped || rate.isPending} onClick={() => rate.mutate({ id: card.id, r: r.id })}>{r.label}{gap(card.next?.[r.id])}</button>
            ))}
          </div>
          {!flipped && <p className="micro">Flip the card to reveal the answer, then rate how well you recalled it.</p>}
        </>
      )}
      {rate.isError && <p role="alert" className="form-error">{rate.error.message}</p>}
      {adding && (
        <Modal title="Create a custom card" onClose={() => setAdding(false)}>
          <form onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            create.mutate({ unitId: String(f.get("unit")), front: String(f.get("front")), ratio: String(f.get("ratio")), citation: String(f.get("citation")), ...(f.get("section") ? { section: String(f.get("section")) } : {}) });
          }}>
            <label>Front (case name or principle)<input name="front" required /></label>
            <label>Ratio<textarea name="ratio" rows={3} required /></label>
            <div className="form-row">
              <label>Statutory section<input name="section" placeholder="e.g. Cap. 23 s.3(3)" /></label>
              <label>Unit<select name="unit"><option value="torts">Torts</option><option value="contract">Contract</option><option value="social-foundations">Social Foundations of Law</option><option value="constitutional">Constitutional</option><option value="legal-systems">Legal Systems and Methods</option><option value="criminal">Criminal Law</option></select></label>
            </div>
            <label>Citation<input name="citation" placeholder="e.g. [1973] EA 358" /></label>
            {create.isError && <p role="alert" className="form-error">{create.error.message}</p>}
            <button className="ink-button" disabled={create.isPending}>{create.isPending ? "Saving…" : "Add card"}</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
