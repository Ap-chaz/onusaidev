import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, Trophy, Users } from "lucide-react";
import { api } from "@/services/api";
import { useGroupPickers } from "@/components/groups/source-options";

export function ConnectLeaderboardsPanel() {
  const pickers = useGroupPickers();
  const [scope, setScope] = useState<"students" | "universities">("students");
  const [period, setPeriod] = useState<"weekly" | "all_time">("weekly");
  const [unitId, setUnitId] = useState("all");

  const boardQuery = useQuery({
    queryKey: ["connect", "leaderboards", scope, period, unitId],
    queryFn: () => api.getConnectLeaderboards({ scope, period, unitId }),
  });

  const rows = boardQuery.data ?? [];

  return (
    <div className="connect-stack">
      <div className="card connect-row-between">
        <div className="segmented tabs" role="tablist" aria-label="Leaderboard scope">
          <button
            type="button"
            role="tab"
            aria-selected={scope === "students"}
            className={scope === "students" ? "selected" : ""}
            onClick={() => setScope("students")}
          >
            <Users size={15} /> Students
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === "universities"}
            className={scope === "universities" ? "selected" : ""}
            onClick={() => setScope("universities")}
          >
            <Building2 size={15} /> Universities
          </button>
        </div>

        <div className="connect-actions" style={{ marginTop: 0 }}>
          <select
            aria-label="Period"
            value={period}
            onChange={(e) => setPeriod(e.target.value as "weekly" | "all_time")}
          >
            <option value="weekly">This Week</option>
            <option value="all_time">All Time</option>
          </select>
          <select
            aria-label="Unit filter"
            value={unitId}
            onChange={(e) => setUnitId(e.target.value)}
          >
            <option value="all">All Units</option>
            {pickers.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <section className="card">
        <div className="connect-row-between">
          <h2>
            <Trophy size={18} /> {scope === "students" ? "Student" : "University"} Leaderboard
          </h2>
          <span className="muted">Computed from moots, IRAC scripts, quizzes & study streaks</span>
        </div>

        {boardQuery.isLoading ? (
          <p className="muted">Loading rankings...</p>
        ) : rows.length === 0 ? (
          <p className="muted">No ranked activity yet for this filter.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="connect-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{scope === "students" ? "Student" : "University"}</th>
                  {scope === "students" && <th>Campus</th>}
                  <th>Moots</th>
                  <th>IRAC</th>
                  <th>Quizzes</th>
                  <th>Streak</th>
                  <th>Score</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.rank}</td>
                    <td>
                      <strong>{r.label}</strong>
                      {scope === "students" && r.studyLevel && (
                        <span className="muted"> · {r.studyLevel.replace("_", " ")}</span>
                      )}
                    </td>
                    {scope === "students" && <td>{r.institutionName ?? "—"}</td>}
                    <td>{r.mootCount}</td>
                    <td>{r.iracCount}</td>
                    <td>{r.quizCorrect}</td>
                    <td>{r.streakDays}d</td>
                    <td>
                      <strong>{r.points}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
