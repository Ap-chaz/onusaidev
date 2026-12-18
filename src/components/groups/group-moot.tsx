import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { api } from "@/services/api";
import { formatEatTime } from "@/lib/time";
import type { GroupMoot as Moot, GroupMootSeat, StudyGroup } from "@/types/api";
import { appendTranscript, VoiceMicButton } from "../ui/voice-input";

const SEATS: { id: GroupMootSeat; label: string }[] = [
  { id: "appellant", label: "Appellant" },
  { id: "respondent", label: "Respondent" },
  { id: "bench", label: "Bench" },
];

const isOpenMoot = (m: Moot) => m.status === "setup" || m.status === "active" || m.status === "judging";

export function GroupMootSection({ group }: { group: StudyGroup }) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["groups"] });
  const problems = useQuery({ queryKey: ["moot-problems"], queryFn: api.getMootProblems });
  const [pick, setPick] = useState("");
  const [openedId, setOpenedId] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const scrolledRef = useRef("");
  const openMoot = group.moots.find(isOpenMoot);
  const start = useMutation({
    mutationFn: () => api.startGroupMoot(group.id, pick || (problems.data?.[0]?.id ?? "")),
    onSuccess: (updated) => {
      if (updated) {
        const before = new Set(group.moots.map((m) => m.id));
        const created = updated.moots.find((m) => !before.has(m.id));
        if (created) setOpenedId(created.id);
        client.setQueryData<StudyGroup[]>(["groups"], (old) =>
          old?.map((g) => (g.id === updated.id ? updated : g)),
        );
      }
      refresh();
    },
  });

  useEffect(() => {
    if (!openedId || scrolledRef.current === openedId) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-moot-id="${openedId}"]`);
    if (!el) return;
    scrolledRef.current = openedId;
    el.scrollIntoView?.({ behavior: "smooth", block: "center" });
    el.focus({ preventScroll: true });
  }, [openedId, group.moots]);

  return (
    <>
      <h3>Group moot</h3>
      <p className="micro">Three seats: appellant, respondent and bench. Two rounds each, then the bench scores. In a group with fewer than three members, one person can hold more than one seat.</p>
      {openMoot && (
        <p className="micro gmoot-open-note" role="status">
          A moot is already open. Begin it or close it before you start another.
        </p>
      )}
      <div ref={listRef}>
        {group.moots.map((m) => (
          <MootCard key={m.id} group={group} moot={m} onChange={refresh} />
        ))}
      </div>
      {!group.moots.length && <p className="muted">No moots yet.</p>}
      {!openMoot && (
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); start.mutate(); }}>
          <select aria-label="Moot problem" value={pick || (problems.data?.[0]?.id ?? "")} onChange={(e) => setPick(e.target.value)}>
            {problems.data?.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
          <button className="ghost" disabled={start.isPending || !problems.data?.length}>{start.isPending ? "Starting…" : "Start a group moot"}</button>
        </form>
      )}
      {start.isError && <p role="alert" className="form-error">{start.error.message}</p>}
    </>
  );
}

function MootCard({ group, moot, onChange }: { group: StudyGroup; moot: Moot; onChange: () => void }) {
  const [text, setText] = useState("");
  const [a, setA] = useState(7);
  const [r, setR] = useState(7);
  const [comment, setComment] = useState("");
  const [copied, setCopied] = useState(false);
  const name = (id?: string) => (id ? group.members.find((m) => m.id === id)?.name ?? "Member" : "Unfilled");
  const next = moot.turns.length % 2 === 0 ? "appellant" : "respondent";
  const speaker = moot.seats[next];
  const mine = speaker === "me";
  const hasDraftSubmission = moot.status === "active" && mine && text.trim().length > 0;
  const hasDraftVerdict = moot.status === "judging" && moot.seats.bench === "me" && comment.trim().length > 0;
  const seat = useMutation({ mutationFn: (v: { s: GroupMootSeat; id: string }) => api.setGroupMootSeat(group.id, moot.id, v.s, v.id), onSuccess: onChange });
  const begin = useMutation({ mutationFn: () => api.beginGroupMoot(group.id, moot.id), onSuccess: onChange });
  const turn = useMutation({ mutationFn: () => api.submitGroupMootTurn(group.id, moot.id, text, false), onSuccess: () => { setText(""); onChange(); } });
  const verdict = useMutation({ mutationFn: () => api.submitGroupMootVerdict(group.id, moot.id, a, r, comment, false), onSuccess: () => { setComment(""); onChange(); } });
  const close = useMutation({
    mutationFn: () =>
      api.closeGroupMoot(group.id, moot.id, {
        ...(hasDraftSubmission ? { draftSubmission: text.trim() } : {}),
        ...(hasDraftVerdict ? { draftVerdict: { appellantScore: a, respondentScore: r, comment: comment.trim() } } : {}),
      }),
    onSuccess: () => {
      setText("");
      setComment("");
      onChange();
    },
  });
  const open = isOpenMoot(moot);
  const err = seat.error ?? begin.error ?? turn.error ?? verdict.error ?? close.error;
  const closeLabel = hasDraftSubmission || hasDraftVerdict ? "Save & close moot" : "Close moot";
  const closeButton = open ? (
    <button className="ghost" type="button" disabled={close.isPending} onClick={() => close.mutate()}>
      {close.isPending ? "Saving & closing…" : closeLabel}
    </button>
  ) : null;
  const totalRounds = Math.max(1, Math.ceil(moot.totalTurns / 2));
  const currentRound = Math.min(totalRounds, Math.floor(moot.turns.length / 2) + 1);
  const savedCount = moot.turns.length;
  const savedSummary = savedCount === 1 ? "1 SUBMISSION SAVED" : `${savedCount} SUBMISSIONS SAVED`;
  const statusLabel =
    moot.status === "setup"
      ? "OPEN · SETTING UP"
      : moot.status === "active"
        ? `OPEN · ROUND ${currentRound} OF ${totalRounds}`
        : moot.status === "judging"
          ? "OPEN · AWAITING BENCH"
          : moot.status === "closed"
            ? `CLOSED · ${savedSummary}`
            : `COMPLETE · ${savedSummary}`;

  function copyTranscript() {
    const lines = [
      `Moot: ${moot.title}`,
      `Issue: ${moot.issue}`,
      `Seats: Appellant (${name(moot.seats.appellant)}), Respondent (${name(moot.seats.respondent)}), Bench (${name(moot.seats.bench)})`,
      "",
      ...moot.turns.flatMap((t) => [
        `Submission ${t.n} — ${t.side.toUpperCase()} (${name(t.authorId)}):`,
        t.text,
        ...(t.benchQuestion ? [`Bench question: ${t.benchQuestion}`] : []),
        "",
      ]),
      ...(moot.verdict
        ? [
            `Verdict: ${moot.verdict.winner === "draw" ? "Draw" : `${moot.verdict.winner === "appellant" ? "Appellant" : "Respondent"} carries the day`} (Appellant ${moot.verdict.appellantScore}/10, Respondent ${moot.verdict.respondentScore}/10)`,
            moot.verdict.comment,
          ]
        : []),
    ];
    navigator.clipboard?.writeText(lines.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }
  return (
    <article
      className={`gmoot${open ? " gmoot-open" : ""}`}
      data-moot-id={moot.id}
      tabIndex={-1}
      aria-label={moot.title}
    >
      <header>
        <strong>{moot.title}</strong>
        <span className="micro">
          {statusLabel}
          {!open && moot.createdAt ? ` · ${formatEatTime(moot.createdAt)}` : ""}
        </span>
      </header>
      <p className="micro">Issue: {moot.issue}</p>
      <div className="gmoot-seats">
        {SEATS.map(({ id, label }) => (
          <label key={id}>{label}
            {moot.status === "setup" ? (
              <select value={moot.seats[id] ?? ""} onChange={(e) => seat.mutate({ s: id, id: e.target.value })}>
                <option value="">Unfilled</option>
                {group.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            ) : <span className="neutral-badge">{name(moot.seats[id])}</span>}
          </label>
        ))}
      </div>
      {moot.status === "setup" && (
        <div className="moot-actions">
          <button className="ink-button" disabled={begin.isPending} onClick={() => begin.mutate()}>{begin.isPending ? "Beginning…" : "Begin moot"}</button>
          {closeButton}
        </div>
      )}
      {moot.turns.map((t) => (
        <section key={t.n} className="moot-round" aria-label={`Submission ${t.n}`}>
          <p className="micro">{t.side.toUpperCase()} · {name(t.authorId).toUpperCase()}</p>
          <p>{t.text}</p>
          <p className="micro">THE BENCH ASKS</p>
          <p className="moot-bench">{t.benchQuestion}</p>
        </section>
      ))}
      {moot.status === "active" && (
        <form onSubmit={(e) => { e.preventDefault(); turn.mutate(); }} className="gmoot-turn">
          <p className="micro">NEXT: {next.toUpperCase()} · {name(speaker).toUpperCase()}</p>
          {mine && (
            <div className="voice-field">
              <textarea rows={5} aria-label="Your submission" value={text} onChange={(e) => setText(e.target.value)} placeholder="May it please the court…" />
              <VoiceMicButton
                disabled={turn.isPending}
                label="Dictate group moot submission"
                value={text}
                onChange={setText}
                onTranscript={(spoken) => setText((prev) => appendTranscript(prev, spoken))}
              />
            </div>
          )}
          <div className="moot-actions">
            {mine && <button className="ink-button" disabled={turn.isPending || !text.trim()}>Submit to the bench</button>}
            {closeButton}
          </div>
        </form>
      )}
      {moot.status === "judging" && (
        <form className="gmoot-turn" onSubmit={(e) => { e.preventDefault(); verdict.mutate(); }}>
          <p className="micro">BENCH: {name(moot.seats.bench).toUpperCase()}</p>
          {moot.seats.bench === "me" && (
            <>
              <label>Appellant score (0–10)<input type="number" min={0} max={10} value={a} onChange={(e) => setA(Math.max(0, Math.min(10, Number(e.target.value) || 0)))} /></label>
              <label>Respondent score (0–10)<input type="number" min={0} max={10} value={r} onChange={(e) => setR(Math.max(0, Math.min(10, Number(e.target.value) || 0)))} /></label>
              <label>
                Comment for the advocates
                <div className="voice-field">
                  <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
                  <VoiceMicButton
                    disabled={verdict.isPending}
                    label="Dictate bench comment"
                    value={comment}
                    onChange={setComment}
                    onTranscript={(spoken) => setComment((prev) => appendTranscript(prev, spoken))}
                  />
                </div>
              </label>
            </>
          )}
          <div className="moot-actions">
            {moot.seats.bench === "me" && <button className="ink-button" disabled={verdict.isPending || !comment.trim()}>Deliver verdict</button>}
            {closeButton}
          </div>
        </form>
      )}
      {moot.verdict && (
        <section className="moot-score" aria-label="Verdict">
          <p className="micro">VERDICT</p>
          <h3>{moot.verdict.winner === "draw" ? "A draw" : `${moot.verdict.winner === "appellant" ? "Appellant" : "Respondent"} carries the day`}</h3>
          <p>Appellant {moot.verdict.appellantScore}/10 · Respondent {moot.verdict.respondentScore}/10</p>
          <p className="micro">{moot.verdict.comment}</p>
        </section>
      )}
      {!open && moot.turns.length === 0 && !moot.verdict && (
        <p className="micro">No submissions were recorded before this moot was closed.</p>
      )}
      {!open && (moot.turns.length > 0 || moot.verdict) && (
        <div className="moot-actions">
          <button className="ghost" type="button" onClick={copyTranscript}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Transcript copied" : "Copy saved transcript"}
          </button>
        </div>
      )}
      {err && <p role="alert" className="form-error">{err.message}</p>}
    </article>
  );
}
