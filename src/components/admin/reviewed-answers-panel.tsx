import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Flag,
  RefreshCw,
  SkipForward,
} from "lucide-react";
import { api } from "@/services/api";
import type { ReviewedAnswerItem } from "@/types/api";

const UNITS = [
  { id: "all", label: "All units" },
  { id: "contract", label: "Law of Contract" },
  { id: "torts", label: "Law of Torts" },
  { id: "constitutional", label: "Constitutional Law" },
  { id: "legal-systems", label: "Legal Systems & Methods" },
  { id: "social-foundations", label: "Social Foundations of Law" },
  { id: "criminal", label: "Criminal Law" },
];

const STATUSES = [
  { id: "all", label: "All statuses" },
  { id: "draft", label: "Draft" },
  { id: "held", label: "Held" },
  { id: "needs_fix", label: "Needs fix" },
  { id: "approved", label: "Approved" },
];

export function ReviewedAnswersPanel() {
  const [unit, setUnit] = useState("all");
  const [status, setStatus] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [flagOpen, setFlagOpen] = useState(false);
  const [correction, setCorrection] = useState("");
  const [doctrineTopic, setDoctrineTopic] = useState("");
  const [notice, setNotice] = useState("");

  const client = useQueryClient();
  const dataQuery = useQuery({
    queryKey: ["admin-reviewed-answers", unit, status],
    queryFn: () => api.getReviewedAnswers(unit, status),
  });
  const suggestionsQuery = useQuery({
    queryKey: ["admin-corpus-suggestions"],
    queryFn: api.getCorpusSuggestions,
  });

  const items = dataQuery.data?.items ?? [];
  const counts = dataQuery.data?.counts ?? {
    total: 0,
    approved: 0,
    draft: 0,
    needs_fix: 0,
    held: 0,
  };

  useEffect(() => {
    const first = items[0];
    if (!first) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !items.some((x) => x.id === selectedId)) {
      setSelectedId(first.id);
    }
  }, [items, selectedId]);

  const currentIdx = items.findIndex((x) => x.id === selectedId);
  const current: ReviewedAnswerItem | null = currentIdx >= 0 ? (items[currentIdx] ?? null) : null;

  useEffect(() => {
    if (current) {
      setCorrection(current.reviewerNote ?? "");
      setFlagOpen(false);
    }
  }, [current?.id]);

  const invalidate = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["admin-reviewed-answers"] }),
      client.invalidateQueries({ queryKey: ["admin-corpus-suggestions"] }),
    ]);
  };

  const approve = useMutation({
    mutationFn: (id: string) => api.approveReviewedAnswer(id),
    onSuccess: async () => {
      setNotice("Answer approved.");
      await invalidate();
    },
  });

  const flag = useMutation({
    mutationFn: ({ id, note, topic }: { id: string; note: string; topic?: string | undefined }) =>
      api.flagReviewedAnswer(id, note, topic),
    onSuccess: async () => {
      setFlagOpen(false);
      setNotice("Flagged as needs_fix and added to Corpus Suggestions.");
      await invalidate();
    },
  });

  const redraft = useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string | undefined }) =>
      api.redraftReviewedAnswer(id, note),
    onSuccess: async () => {
      setNotice("Redrafted with your correction (status reset to draft for review).");
      await invalidate();
    },
  });

  const [bulkTarget, setBulkTarget] = useState<number | null>(null);
  const [bulkTyped, setBulkTyped] = useState("");

  const bulkApprove = useMutation({
    mutationFn: (expectedCount: number) =>
      api.bulkApproveReviewedAnswers(unit, status === "all" ? "draft" : status, expectedCount),
    onSuccess: async (res) => {
      setNotice(
        `Approved ${res.approvedCount} answer(s). You can undo this with “Undo last bulk approval”.`,
      );
      setBulkTarget(null);
      setBulkTyped("");
      await invalidate();
    },
  });

  const undoBulk = useMutation({
    mutationFn: () => api.revertLastBulkApproval(),
    onSuccess: async (res) => {
      setNotice(
        res.revertedCount > 0
          ? `Put ${res.revertedCount} answer(s) back to draft.`
          : "No bulk approval to undo.",
      );
      await invalidate();
    },
  });

  function jumpNextUnreviewed() {
    const start = currentIdx >= 0 ? currentIdx + 1 : 0;
    const after = items.slice(start).find((x) => x.status !== "approved");
    const wrapped = after ?? items.find((x) => x.status !== "approved");
    if (wrapped) setSelectedId(wrapped.id);
  }

  function handleBulkApprove() {
    const targetCount =
      (status === "all" ? "draft" : status) === "draft"
        ? items.filter((x) => x.status === "draft").length
        : items.filter((x) => x.status === status).length;
    if (!targetCount) return;
    setBulkTyped("");
    setBulkTarget(targetCount);
  }

  return (
    <div className="admin-panel">
      <div className="filter-row" style={{ alignItems: "flex-end", flexWrap: "wrap", gap: "12px" }}>
        <label>
          Unit
          <select value={unit} onChange={(e) => setUnit(e.target.value)}>
            {UNITS.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <span className="verified-badge">
            {counts.approved}/{counts.total} reviewed
          </span>
          <span className="micro">
            Draft: {counts.draft} · Held: {counts.held} · Needs fix: {counts.needs_fix}
          </span>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginLeft: "auto" }}>
          <a className="ghost" href={api.exportNeedsFixCsvUrl()} download="needs-fix-answers.csv">
            <Download size={14} /> Export needs_fix CSV
          </a>
          <button
            type="button"
            className="ghost"
            disabled={bulkApprove.isPending || items.length === 0}
            onClick={handleBulkApprove}
          >
            <Check size={14} /> Bulk approve filtered
          </button>
          <button
            type="button"
            className="ghost"
            disabled={undoBulk.isPending}
            onClick={() => {
              if (window.confirm("Put the most recent bulk approval back to draft?"))
                undoBulk.mutate();
            }}
          >
            Undo last bulk approval
          </button>
        </div>
      </div>

      {bulkTarget !== null && (
        <div role="alertdialog" aria-label="Confirm bulk approval" className="bulk-confirm">
          <p>
            <strong>
              You are about to mark {bulkTarget} AI-drafted answer{bulkTarget === 1 ? "" : "s"} as
              reviewed.
            </strong>{" "}
            Students will see them labelled as reviewed by you. Only do this if you have read them.
          </p>
          <label>
            Type APPROVE to confirm
            <input
              value={bulkTyped}
              onChange={(e) => setBulkTyped(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              className="ghost"
              disabled={bulkTyped.trim() !== "APPROVE" || bulkApprove.isPending}
              onClick={() => bulkApprove.mutate(bulkTarget)}
            >
              Approve {bulkTarget}
            </button>
            <button type="button" className="ghost" onClick={() => setBulkTarget(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {notice && <p className="micro">{notice}</p>}
      {(approve.isError ||
        flag.isError ||
        redraft.isError ||
        bulkApprove.isError ||
        undoBulk.isError) && (
        <p role="alert" className="form-error">
          {
            (approve.error ?? flag.error ?? redraft.error ?? bulkApprove.error ?? undoBulk.error)
              ?.message
          }
        </p>
      )}

      {dataQuery.isLoading ? (
        <p className="micro">Loading drafted answers…</p>
      ) : !items.length ? (
        <div className="empty-state">
          <h2>No drafted answers match this filter</h2>
          <p>Run the draft script or change the unit/status filter.</p>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: "16px",
            alignItems: "start",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              maxHeight: "540px",
              overflowY: "auto",
            }}
          >
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`brief-card ${item.id === current?.id ? "selected" : ""}`}
                style={{
                  textAlign: "left",
                  borderColor: item.id === current?.id ? "var(--ink)" : undefined,
                }}
                onClick={() => setSelectedId(item.id)}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                  <span className="micro">
                    {item.unitId.toUpperCase()} · {item.questionId}
                  </span>
                  <span className="treatment">{item.status}</span>
                </div>
                <p style={{ margin: "6px 0 0", fontSize: "14px" }}>
                  {item.questionText.slice(0, 110)}
                  {item.questionText.length > 110 ? "…" : ""}
                </p>
              </button>
            ))}
          </div>

          {current && (
            <article className="settings-card" style={{ margin: 0 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "8px",
                }}
              >
                <span className="micro">
                  {current.unitId.toUpperCase()} · {current.questionId} · Model: {current.modelUsed}
                </span>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <span className="treatment">Status: {current.status}</span>
                  <span className="treatment">Reasoning: {current.reasoningCheck}</span>
                </div>
              </div>

              <h3 style={{ marginTop: "10px" }}>Question</h3>
              <p>{current.questionText}</p>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", margin: "12px 0" }}>
                <button
                  type="button"
                  className="ghost"
                  disabled={currentIdx <= 0}
                  onClick={() => {
                    const prev = items[currentIdx - 1];
                    if (prev) setSelectedId(prev.id);
                  }}
                >
                  <ChevronLeft size={14} /> Previous
                </button>
                <button
                  type="button"
                  className="ghost"
                  disabled={currentIdx < 0 || currentIdx >= items.length - 1}
                  onClick={() => {
                    const next = items[currentIdx + 1];
                    if (next) setSelectedId(next.id);
                  }}
                >
                  Next <ChevronRight size={14} />
                </button>
                <button type="button" className="ghost" onClick={jumpNextUnreviewed}>
                  <SkipForward size={14} /> Next unreviewed
                </button>
              </div>

              <h3>Sources used ({current.sources.length})</h3>
              <p className="mono" style={{ fontSize: "12px" }}>
                {current.sources.length ? current.sources.join(", ") : "None"}
              </p>

              {current.gaps.length > 0 && (
                <>
                  <h3>Gaps / Critic Notes</h3>
                  <p className="form-error">{current.gaps.join("; ")}</p>
                </>
              )}

              <h3>Draft Answer</h3>
              <div
                style={{
                  whiteSpace: "pre-wrap",
                  background: "var(--paper)",
                  border: "1px solid var(--border)",
                  borderRadius: "8px",
                  padding: "12px",
                  maxHeight: "340px",
                  overflowY: "auto",
                  fontSize: "14px",
                }}
              >
                {current.correctedAnswerMarkdown || current.answerMarkdown}
              </div>

              {current.reviewerNote && (
                <p className="micro" style={{ marginTop: "8px" }}>
                  <strong>Reviewer note:</strong> {current.reviewerNote}
                </p>
              )}

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "14px" }}>
                <button
                  type="button"
                  className="ink-button"
                  disabled={approve.isPending}
                  onClick={() => approve.mutate(current.id)}
                >
                  <Check size={15} /> Approve
                </button>
                <button type="button" className="ghost" onClick={() => setFlagOpen((v) => !v)}>
                  <Flag size={15} /> Flag as wrong
                </button>
                {(current.status === "needs_fix" || current.reviewerNote) && (
                  <button
                    type="button"
                    className="ghost"
                    disabled={redraft.isPending}
                    onClick={() =>
                      redraft.mutate({ id: current.id, note: correction || undefined })
                    }
                  >
                    <RefreshCw size={15} /> Redraft with my correction
                  </button>
                )}
              </div>

              {flagOpen && (
                <form
                  style={{
                    marginTop: "12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    flag.mutate({
                      id: current.id,
                      note: correction,
                      topic: doctrineTopic || undefined,
                    });
                  }}
                >
                  <label>
                    Doctrine / topic (optional)
                    <input
                      value={doctrineTopic}
                      onChange={(e) => setDoctrineTopic(e.target.value)}
                      placeholder="e.g. past_consideration, unilateral_offer"
                    />
                  </label>
                  <label>
                    Your correction (the right law/conclusion in your own words)
                    <textarea
                      rows={4}
                      required
                      value={correction}
                      onChange={(e) => setCorrection(e.target.value)}
                      placeholder="State the governing rule, exception, and conclusion..."
                    />
                  </label>
                  <button type="submit" className="ink-button" disabled={flag.isPending}>
                    Save correction (needs_fix)
                  </button>
                </form>
              )}
            </article>
          )}
        </div>
      )}

      <section className="settings-card" style={{ marginTop: "20px" }}>
        <h2>Corpus Suggestions ({suggestionsQuery.data?.length ?? 0})</h2>
        <p className="muted">
          Corrections logged when flagging answers — use these to add new <code>study_topics</code>{" "}
          exceptions or <code>legal_sources</code>.
        </p>
        {!suggestionsQuery.data?.length ? (
          <p className="micro">No corpus suggestions recorded yet.</p>
        ) : (
          <ul style={{ display: "flex", flexDirection: "column", gap: "8px", paddingLeft: "18px" }}>
            {suggestionsQuery.data.map((s) => (
              <li key={s.id}>
                <strong>{s.questionId}</strong>
                {s.doctrineTopic ? ` (${s.doctrineTopic})` : ""}: {s.note}{" "}
                <span className="micro">· {new Date(s.createdAt).toLocaleDateString()}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
