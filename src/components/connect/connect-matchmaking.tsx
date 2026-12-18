import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Gavel, Loader2, Lock } from "lucide-react";
import { api } from "@/services/api";
import { useGroupPickers } from "@/components/groups/source-options";
import { useMatchmakingStatus } from "./use-connect-polling";
import type { ConnectProfile } from "@/types/api";

export function ConnectMatchmakingPanel({ profile }: { profile: ConnectProfile }) {
  const client = useQueryClient();
  const pickers = useGroupPickers();
  const [unitId, setUnitId] = useState("contract");
  const [preferredSide, setPreferredSide] = useState<"appellant" | "respondent" | "any">("any");
  const [err, setErr] = useState("");

  const statusQuery = useMatchmakingStatus(Boolean(profile.proAccess));

  const joinMut = useMutation({
    mutationFn: () => api.joinConnectMatchmaking({ unitId, preferredSide }),
    onSuccess: async () => {
      setErr("");
      await client.invalidateQueries({ queryKey: ["connect", "matchmaking"] });
    },
    onError: (e) => setErr(e instanceof Error ? e.message : "Could not join matchmaking."),
  });

  const leaveMut = useMutation({
    mutationFn: api.leaveConnectMatchmaking,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["connect", "matchmaking"] });
    },
  });

  if (!profile.proAccess) {
    return (
      <section className="card connect-gate-card">
        <span className="neutral-badge">
          <Lock size={14} /> Student (Semester Scholar) & up
        </span>
        <h2>Cross-Campus Live Moot Matchmaking</h2>
        <p className="muted">
          Pair with a verified law student from another Kenyan university for a live 4-round moot on
          the Group Moot bench.
        </p>
        <Link to="/app/pricing" className="primary">
          Upgrade to Student Plan
        </Link>
      </section>
    );
  }

  const st = statusQuery.data ?? { state: "idle" as const };

  return (
    <div className="connect-stack">
      <section className="card connect-form">
        <h2>
          <Gavel size={18} /> Live Cross-Campus Moot Matchmaking
        </h2>
        <p className="muted">
          Pick a unit and side. Onus pairs you with a verified opponent from a different campus and
          opens a live Group Moot room automatically.
        </p>

        {st.state === "idle" && (
          <>
            <div className="connect-grid-2">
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
                <span>Preferred side</span>
                <select
                  value={preferredSide}
                  onChange={(e) =>
                    setPreferredSide(e.target.value as "appellant" | "respondent" | "any")
                  }
                >
                  <option value="any">Either side</option>
                  <option value="appellant">Appellant</option>
                  <option value="respondent">Respondent</option>
                </select>
              </label>
            </div>
            {err && <p className="error-text">{err}</p>}
            <div className="connect-actions">
              <button
                type="button"
                className="primary"
                disabled={!profile.verified || joinMut.isPending}
                onClick={() => joinMut.mutate()}
              >
                {joinMut.isPending ? "Searching..." : "Find Cross-Campus Opponent"}
              </button>
            </div>
          </>
        )}

        {st.state === "waiting" && (
          <div className="connect-privacy-box">
            <p className="connect-author">
              <Loader2 size={16} className="spin" /> Waiting for an opponent from another campus in{" "}
              <strong>{st.unitId}</strong> ({st.preferredSide})...
            </p>
            <div className="connect-actions">
              <button
                type="button"
                className="ghost"
                disabled={leaveMut.isPending}
                onClick={() => leaveMut.mutate()}
              >
                Leave queue
              </button>
            </div>
          </div>
        )}

        {st.state === "matched" && (
          <div className="connect-privacy-box">
            <h3>Matched with @{st.opponentHandle}</h3>
            {st.opponentInstitution && <p className="muted">Campus: {st.opponentInstitution}</p>}
            <p className="muted">Your cross-campus Group Moot is active in Study Groups.</p>
            <div className="connect-actions">
              <Link to="/app/groups" className="primary">
                Open Moot Room in Study Groups
              </Link>
              <button
                type="button"
                className="ghost"
                disabled={leaveMut.isPending}
                onClick={() => leaveMut.mutate()}
              >
                Reset queue
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
