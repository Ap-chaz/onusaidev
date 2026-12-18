import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/services/api";
import type { GroupCard, StudyGroup } from "@/types/api";
import { appendTranscript, VoiceMicButton } from "../ui/voice-input";

export function GroupDeck({ group }: { group: StudyGroup }) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["groups"] });
  const add = useMutation({ mutationFn: (v: { f: string; b: string }) => api.addGroupCard(group.id, v.f, v.b), onSuccess: refresh });
  const review = useMutation({ mutationFn: (v: { id: string; ok: boolean }) => api.reviewGroupCard(group.id, v.id, v.ok), onSuccess: refresh });
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [queue, setQueue] = useState<GroupCard[] | null>(null);
  const [reviewTotal, setReviewTotal] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const name = (id: string) => group.members.find((m) => m.id === id)?.name ?? "Member";
  const missed = (c: GroupCard) => c.missedBy.length;
  const ranked = [...group.deck].sort((a, b) => missed(b) - missed(a));
  const card = queue?.[0];
  function answer(ok: boolean) {
    if (!card) return;
    review.mutate({ id: card.id, ok });
    setFlipped(false);
    setQueue((q) => (q && q.length > 1 ? q.slice(1) : null));
  }
  return (
    <>
      <h3>Shared flashcard deck</h3>
      {queue && card ? (
        <div className="gdeck-review" aria-live="polite">
          <p className="micro">CARD {Math.max(1, reviewTotal - queue.length + 1)} OF {reviewTotal}</p>
          <button className="gdeck-card" onClick={() => setFlipped((f) => !f)} aria-label={flipped ? "Show question" : "Show answer"}>
            <span className="micro">{flipped ? "ANSWER" : "QUESTION"} · tap to flip</span>
            <strong>{flipped ? card.back : card.front}</strong>
          </button>
          <div className="gdeck-actions">
            <button className="ghost" disabled={!flipped} onClick={() => answer(false)}>Missed it</button>
            <button className="ink-button" disabled={!flipped} onClick={() => answer(true)}>Got it</button>
            <button className="ghost" onClick={() => { setQueue(null); setFlipped(false); }}>End review</button>
          </div>
        </div>
      ) : (
        <>
          <div className="gdeck-head">
            <p className="micro">{group.deck.length} CARDS · SORTED BY MOST MISSED BY THE GROUP</p>
            <button className="ghost" disabled={!group.deck.length} onClick={() => { setQueue(ranked); setReviewTotal(ranked.length); setFlipped(false); }}>Review deck</button>
          </div>
          <ul className="gdeck-list">
            {ranked.map((c) => (
              <li key={c.id}>
                <p>{c.front}</p>
                <span className="micro">
                  by {name(c.authorId)} · {missed(c) ? `missed by ${c.missedBy.map(name).join(", ")}` : c.gotBy.length ? "everyone who tried got it" : "not reviewed yet"}
                </span>
              </li>
            ))}
            {!group.deck.length && <li className="muted">No cards yet. Add the first one below.</li>}
          </ul>
        </>
      )}
      <form className="note-form" onSubmit={(e) => { e.preventDefault(); add.mutate({ f: front, b: back }, { onSuccess: () => { setFront(""); setBack(""); } }); }}>
        <label>Question<input value={front} onChange={(e) => setFront(e.target.value)} placeholder="e.g. What did Pao On v Lau Yiu Long decide?" /></label>
        <label>
          Answer
          <div className="voice-field">
            <textarea rows={2} value={back} onChange={(e) => setBack(e.target.value)} />
            <VoiceMicButton
              disabled={add.isPending}
              label="Dictate flashcard answer"
              value={back}
              onChange={setBack}
              onTranscript={(spoken) => setBack((prev) => appendTranscript(prev, spoken))}
            />
          </div>
        </label>
        <button className="ghost" disabled={add.isPending || !front.trim() || !back.trim()}>Add to group deck</button>
      </form>
      {(add.error ?? review.error) && <p role="alert" className="form-error">{(add.error ?? review.error)?.message}</p>}
    </>
  );
}
