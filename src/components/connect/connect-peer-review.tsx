import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Scale, Send } from "lucide-react";
import { api } from "@/services/api";
import { useGroupPickers } from "@/components/groups/source-options";
import { VoiceMicButton } from "@/components/ui/voice-input";
import type { ConnectProfile } from "@/types/api";

export function ConnectPeerReviewPanel({ profile }: { profile: ConnectProfile }) {
  const client = useQueryClient();
  const pickers = useGroupPickers();
  const [unitId, setUnitId] = useState("contract");
  const [questionText, setQuestionText] = useState("");
  const [answerText, setAnswerText] = useState("");
  const [feedbackById, setFeedbackById] = useState<Record<string, string>>({});
  const [scoreById, setScoreById] = useState<Record<string, number>>({});
  const [err, setErr] = useState("");

  const listQuery = useQuery({
    queryKey: ["connect", "peer-reviews"],
    queryFn: api.listConnectPeerReviews,
    enabled: Boolean(profile.proAccess),
  });

  const createMut = useMutation({
    mutationFn: () =>
      api.createConnectPeerReview({
        unitId,
        questionText: questionText.trim(),
        answerText: answerText.trim(),
      }),
    onSuccess: async () => {
      setErr("");
      setQuestionText("");
      setAnswerText("");
      await client.invalidateQueries({ queryKey: ["connect", "peer-reviews"] });
    },
    onError: (e) => setErr(e instanceof Error ? e.message : "Could not submit for peer review."),
  });

  const claimMut = useMutation({
    mutationFn: api.claimConnectPeerReview,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["connect", "peer-reviews"] });
    },
    onError: (e) => setErr(e instanceof Error ? e.message : "Could not claim submission."),
  });

  const submitMut = useMutation({
    mutationFn: ({
      id,
      peerFeedback,
      peerScore,
    }: {
      id: string;
      peerFeedback: string;
      peerScore: number;
    }) => api.submitConnectPeerReview(id, { peerFeedback, peerScore }),
    onSuccess: async () => {
      setErr("");
      await client.invalidateQueries({ queryKey: ["connect", "peer-reviews"] });
      await client.invalidateQueries({ queryKey: ["connect", "profile"] });
    },
    onError: (e) => setErr(e instanceof Error ? e.message : "Could not submit review."),
  });

  if (!profile.proAccess) {
    return (
      <section className="card connect-gate-card">
        <span className="neutral-badge">
          <Lock size={14} /> Student (Semester Scholar) & up
        </span>
        <h2>Peer IRAC Review + AI Second Opinion</h2>
        <p className="muted">
          Swap IRAC scripts with verified law students across Kenya and compare peer feedback
          against Onus AI&apos;s examiner mark.
        </p>
        <Link to="/app/pricing" className="primary">
          Upgrade to Student Plan
        </Link>
      </section>
    );
  }

  return (
    <div className="connect-stack">
      {profile.verified && (
        <form
          className="card connect-form"
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
        >
          <h2>
            <Scale size={18} /> Submit an IRAC Script for Peer Swap
          </h2>
          <label className="field">
            <span>Unit</span>
            <select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              {pickers.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Problem question</span>
            <div className="voice-field">
              <textarea
                rows={2}
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                minLength={10}
                maxLength={2000}
                required
              />
              <VoiceMicButton
                value={questionText}
                onChange={setQuestionText}
                disabled={createMut.isPending}
                onTranscript={(t) => setQuestionText((prev) => (prev ? `${prev} ${t}` : t))}
              />
            </div>
          </label>
          <label className="field">
            <span>Your IRAC answer</span>
            <div className="voice-field">
              <textarea
                rows={4}
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                minLength={40}
                maxLength={20000}
                required
              />
              <VoiceMicButton
                value={answerText}
                onChange={setAnswerText}
                disabled={createMut.isPending}
                onTranscript={(t) => setAnswerText((prev) => (prev ? `${prev} ${t}` : t))}
              />
            </div>
          </label>
          {err && <p className="error-text">{err}</p>}
          <div className="connect-actions">
            <button type="submit" className="primary" disabled={createMut.isPending}>
              <Send size={15} /> {createMut.isPending ? "Submitting..." : "Post for Peer Review"}
            </button>
          </div>
        </form>
      )}

      <section className="connect-posts">
        <h3>Peer Review Queue & Completed Swaps</h3>
        {(listQuery.data ?? []).map((item) => (
          <article key={item.id} className="card connect-post">
            <div className="connect-post-meta">
              <div className="connect-author">
                <strong>@{item.authorHandle}</strong>
                <span className="neutral-badge">{item.unitId}</span>
                <span className="neutral-badge">{item.status}</span>
              </div>
              {item.reviewerHandle && (
                <span className="muted">Reviewer: @{item.reviewerHandle}</span>
              )}
            </div>
            <p>
              <strong>Question:</strong> {item.questionText}
            </p>
            <p className="connect-post-body">{item.answerText}</p>

            {item.status === "open" && !item.isMine && profile.verified && (
              <div className="connect-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={claimMut.isPending}
                  onClick={() => claimMut.mutate(item.id)}
                >
                  Claim & Mark (+5 unit rep)
                </button>
              </div>
            )}

            {item.status === "claimed" && item.isMyClaim && (
              <form
                className="connect-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitMut.mutate({
                    id: item.id,
                    peerFeedback: (feedbackById[item.id] ?? "").trim(),
                    peerScore: scoreById[item.id] ?? 16,
                  });
                }}
              >
                <label className="field">
                  <span>Score (out of 25)</span>
                  <input
                    type="number"
                    min={0}
                    max={25}
                    value={scoreById[item.id] ?? 16}
                    onChange={(e) =>
                      setScoreById((prev) => ({ ...prev, [item.id]: Number(e.target.value) }))
                    }
                  />
                </label>
                <label className="field">
                  <span>Peer feedback</span>
                  <div className="voice-field">
                    <textarea
                      rows={3}
                      value={feedbackById[item.id] ?? ""}
                      onChange={(e) =>
                        setFeedbackById((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      minLength={15}
                      maxLength={4000}
                      required
                    />
                    <VoiceMicButton
                      value={feedbackById[item.id] ?? ""}
                      onChange={(next) =>
                        setFeedbackById((prev) => ({ ...prev, [item.id]: next }))
                      }
                      disabled={submitMut.isPending}
                      onTranscript={(t) =>
                        setFeedbackById((prev) => ({
                          ...prev,
                          [item.id]: prev[item.id] ? `${prev[item.id]} ${t}` : t,
                        }))
                      }
                    />
                  </div>
                </label>
                <button type="submit" className="primary" disabled={submitMut.isPending}>
                  {submitMut.isPending ? "Running AI second opinion..." : "Submit Peer Review"}
                </button>
              </form>
            )}

            {item.status === "reviewed" && (
              <div className="connect-privacy-box">
                <p>
                  <strong>Peer mark:</strong> {item.peerScore}/25 — {item.peerFeedback}
                </p>
                {item.aiReview && (
                  <p className="muted">
                    <strong>AI second opinion:</strong> {item.aiReview.band} ({item.aiReview.score}/
                    {item.aiReview.outOf})
                  </p>
                )}
              </div>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}
