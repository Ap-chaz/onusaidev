import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Star, ThumbsUp } from "lucide-react";
import { api } from "@/services/api";
import { VoiceMicButton } from "@/components/ui/voice-input";
import { formatEatTime } from "@/lib/time";
import type { ConnectProfile } from "@/types/api";

export function ConnectChallengePanel({ profile }: { profile: ConnectProfile }) {
  const client = useQueryClient();
  const [selectedId, setSelectedId] = useState("");
  const [answerText, setAnswerText] = useState("");
  const [notice, setNotice] = useState("");
  const [err, setErr] = useState("");

  const listQuery = useQuery({
    queryKey: ["connect", "challenges"],
    queryFn: api.listConnectChallenges,
  });

  const challenges = listQuery.data ?? [];
  const active = challenges.find((c) => c.id === selectedId) ?? challenges[0];

  const detailQuery = useQuery({
    queryKey: ["connect", "challenge", active?.id],
    queryFn: () => api.getConnectChallenge(active!.id),
    enabled: Boolean(active?.id),
  });

  const submitMut = useMutation({
    mutationFn: () => api.submitConnectChallengeEntry(active!.id, answerText.trim()),
    onSuccess: async (res) => {
      setErr("");
      setAnswerText("");
      setNotice(
        `Submitted & marked (${res.entry.iracBand} · ${res.entry.iracScore}/${res.entry.iracOutOf}). +${res.pointsAwarded} unit reputation points.`,
      );
      await client.invalidateQueries({ queryKey: ["connect", "challenge", active?.id] });
      await client.invalidateQueries({ queryKey: ["connect", "challenges"] });
      await client.invalidateQueries({ queryKey: ["connect", "profile"] });
    },
    onError: (e) => {
      setNotice("");
      setErr(e instanceof Error ? e.message : "Could not submit entry.");
    },
  });

  const voteMut = useMutation({
    mutationFn: (entryId: string) => api.voteConnectChallengeEntry(active!.id, entryId),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["connect", "challenge", active?.id] });
    },
  });

  const detail = detailQuery.data ?? active;

  if (listQuery.isLoading) {
    return (
      <div className="card">
        <p className="muted">Loading Case of the Week...</p>
      </div>
    );
  }
  if (!detail) {
    return (
      <div className="card">
        <p className="muted">No Case of the Week has been scheduled yet.</p>
      </div>
    );
  }

  return (
    <div className="connect-stack">
      {challenges.length > 1 && (
        <div className="card connect-row-between">
          <span>Select challenge</span>
          <select
            aria-label="Challenge"
            value={detail.id}
            onChange={(e) => setSelectedId(e.target.value)}
          >
            {challenges.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.status})
              </option>
            ))}
          </select>
        </div>
      )}

      <section className="card">
        <div className="connect-row-between">
          <span className="eyebrow">
            CASE OF THE WEEK · {detail.unitId.toUpperCase()} · {detail.status.toUpperCase()}
          </span>
          <span className="muted">Closes {formatEatTime(detail.endsAt)}</span>
        </div>
        <h2>{detail.title}</h2>
        {detail.briefName && (
          <p className="muted">
            Authority: <strong>{detail.briefName}</strong> ({detail.briefCitation})
          </p>
        )}
        <p>{detail.prompt}</p>
      </section>

      {detail.status === "active" && profile.verified && (
        <form
          className="card connect-form"
          onSubmit={(e) => {
            e.preventDefault();
            submitMut.mutate();
          }}
        >
          <h3>Submit Your IRAC Answer</h3>
          <div className="voice-field">
            <textarea
              rows={5}
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              placeholder="Write your Issue, Rule, Application, and Conclusion..."
              minLength={40}
              maxLength={20000}
              required
            />
            <VoiceMicButton
              value={answerText}
              onChange={setAnswerText}
              disabled={submitMut.isPending}
              onTranscript={(t) => setAnswerText((prev) => (prev ? `${prev} ${t}` : t))}
            />
          </div>
          {notice && <p className="status-note">{notice}</p>}
          {err && <p className="error-text">{err}</p>}
          <div className="connect-actions">
            <button type="submit" className="primary" disabled={submitMut.isPending}>
              <Award size={16} />
              {submitMut.isPending ? "Marking IRAC..." : "Submit & Score"}
            </button>
          </div>
        </form>
      )}

      <section className="connect-posts">
        <h3>Entries ({detail.entries?.length ?? detail.entryCount})</h3>
        {(detail.entries ?? []).map((entry) => (
          <article key={entry.id} className="card connect-post">
            <div className="connect-post-meta">
              <div className="connect-author">
                <strong>@{entry.authorHandle}</strong>
                {entry.authorInstitution && (
                  <span className="muted">· {entry.authorInstitution}</span>
                )}
                <span className="neutral-badge">
                  {entry.iracBand} ({entry.iracScore}/{entry.iracOutOf})
                </span>
                {entry.isFeatured && (
                  <span className="status-badge verified">
                    <Star size={12} /> Featured
                  </span>
                )}
              </div>
              <span className="muted">{formatEatTime(entry.createdAt)}</span>
            </div>
            <p className="connect-post-body">{entry.answerText}</p>
            <div className="connect-post-actions">
              <button
                type="button"
                className={`ghost ${entry.myVote ? "active" : ""}`}
                disabled={!profile.verified || entry.authorHandle === profile.handle}
                onClick={() => voteMut.mutate(entry.id)}
              >
                <ThumbsUp size={14} /> Vote ({entry.voteCount})
              </button>
            </div>
          </article>
        ))}
        {!(detail.entries ?? []).length && (
          <div className="card">
            <p className="muted">No entries submitted yet.</p>
          </div>
        )}
      </section>
    </div>
  );
}
