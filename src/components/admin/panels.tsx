import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, RefreshCw, UserPlus } from "lucide-react";
import { api, ADMIN_API_LIVE } from "@/services/api";
import type { AdminUser, Institution, UserRole, UsageSettings } from "@/types/api";
import { ErrorState, Loading, Modal } from "../common";

const when = (iso: string) => iso.slice(0, 16).replace("T", " ");

export function SyncLog() {
  const log = useQuery({ queryKey: ["sync"], queryFn: api.getSyncLog });
  return (
    <section>
      <h2 className="section-title">Daily Kenya Law sync log</h2>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Run</th>
              <th>Status</th>
              <th>Added</th>
              <th>Updated</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {log.data?.map((l) => (
              <tr key={l.id}>
                <td className="mono">{when(l.ranAt)}</td>
                <td>{l.status}</td>
                <td className="mono">{l.added}</td>
                <td className="mono">{l.updated}</td>
                <td>{l.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {log.isError && (
        <p role="alert" className="form-error">
          {log.error.message}
        </p>
      )}
      <p className="micro">{ADMIN_API_LIVE ? "Recent corpus ingestion and re-index job runs." : "Offline preview job log."}</p>
    </section>
  );
}

export function OverviewPanel() {
  const docs = useQuery({ queryKey: ["documents"], queryFn: api.getDocuments });
  const flags = useQuery({ queryKey: ["flags"], queryFn: api.getFlags });
  const hist = useQuery({ queryKey: ["eval-history"], queryFn: api.getEvalHistory });
  const usage = useQuery({ queryKey: ["usage"], queryFn: api.getUsage });
  const settings = useQuery({ queryKey: ["usage-settings"], queryFn: api.getUsageSettings });
  const audit = useQuery({ queryKey: ["audit"], queryFn: api.getAuditLog });
  const err = docs.error ?? flags.error ?? hist.error ?? usage.error ?? audit.error;
  if (err)
    return (
      <ErrorState
        error={err}
        retry={() => {
          docs.refetch();
          flags.refetch();
          hist.refetch();
          usage.refetch();
          audit.refetch();
        }}
      />
    );
  if (!docs.data || !flags.data || !hist.data || !usage.data || !audit.data)
    return <Loading label="Loading overview…" />;
  const pending = docs.data.filter((d) => d.status === "pending_review").length;
  const unassigned = flags.data.filter((f) => f.status === "open" && !f.assigneeId).length;
  const open = flags.data.filter((f) => f.status === "open").length;
  const last = hist.data[hist.data.length - 1];
  const prev = hist.data[hist.data.length - 2];
  const over = settings.data ? usage.data.budgetUsedPct >= settings.data.alertThresholdPct : false;
  const todo = [
    pending > 0 && {
      to: "documents" as const,
      text: `${pending} document${pending === 1 ? "" : "s"} pending review`,
    },
    open > 0 && {
      to: "flags" as const,
      text: `${open} open flagged answer${open === 1 ? "" : "s"}${unassigned ? `, ${unassigned} unassigned` : ""}`,
    },
    last &&
      last.passRate < 90 && {
        to: "eval" as const,
        text: `Verified accuracy is ${last.passRate}%. Check the failing cases`,
      },
    over && {
      to: "usage" as const,
      text: `AI spend is at ${usage.data.budgetUsedPct}% of today's budget`,
    },
  ].filter(Boolean) as { to: "documents" | "flags" | "eval" | "usage"; text: string }[];
  return (
    <div>
      <div className="kpi-strip">
        <div className="kpi">
          <span className="micro">CORPUS</span>
          <strong>{docs.data.filter((d) => d.status === "indexed").length}</strong>
        </div>
        <div className="kpi">
          <span className="micro">OPEN FLAGS</span>
          <strong>{open}</strong>
        </div>
        <div className="kpi">
          <span className="micro">VERIFIED ACCURACY</span>
          <strong>
            {last ? `${Math.round(last.passRate)}%` : "–"}
            {last && prev && (
              <small>
                {" "}
                {last.passRate >= prev.passRate ? "▲" : "▼"}{" "}
                {Math.abs(Math.round((last.passRate - prev.passRate) * 10) / 10)}
              </small>
            )}
          </strong>
        </div>
        <div className="kpi">
          <span className="micro">SPEND TODAY</span>
          <strong>KES {usage.data.spendTodayKes}</strong>
        </div>
      </div>
      <h2 className="section-title">Needs attention</h2>
      {todo.length ? (
        <ul className="attention-list">
          {todo.map((t) => (
            <li key={t.to}>
              <AlertTriangle size={16} />
              <Link to="/app/admin" search={{ tab: t.to }}>
                {t.text}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Nothing needs attention right now.</p>
      )}
      <h2 className="section-title">Recent admin activity</h2>
      <ul className="history-list">
        {audit.data.slice(0, 5).map((a) => (
          <li key={a.id}>
            <span className="micro">
              {when(a.at)} · {a.actor}
            </span>{" "}
            {a.target}: {a.detail}
          </li>
        ))}
      </ul>
      <p className="micro">
        Estimated spend assumes KES 8 per uncached model response.
      </p>
    </div>
  );
}

export function EvalPanel() {
  const ev = useQuery({ queryKey: ["eval"], queryFn: api.getEval });
  const hist = useQuery({ queryKey: ["eval-history"], queryFn: api.getEvalHistory });
  const client = useQueryClient();
  const [failedOnly, setFailedOnly] = useState(true);
  const run = useMutation({
    mutationFn: api.runEval,
    onSuccess: async (d) => {
      client.setQueryData(["eval"], d);
      await client.invalidateQueries({ queryKey: ["eval-history"] });
      await client.invalidateQueries({ queryKey: ["audit"] });
    },
  });
  if (ev.isLoading) return <Loading label="Loading eval suite…" />;
  if (ev.isError) return <ErrorState error={ev.error} retry={() => ev.refetch()} />;
  const d = ev.data;
  if (!d) return null;
  const h = hist.data ?? [];
  const prev = h.length > 1 ? h[h.length - 2] : undefined;
  const rows = d.results.filter((r) => !failedOnly || !r.passed);
  return (
    <div>
      <div className="kpi-strip">
        <div className="kpi">
          <span className="micro">VERIFIED ACCURACY</span>
          <strong>
            {Math.round(d.passRate)}%
            {prev && (
              <small>
                {" "}
                {d.passRate >= prev.passRate ? "▲" : "▼"}{" "}
                {Math.abs(Math.round((d.passRate - prev.passRate) * 10) / 10)} vs last run
              </small>
            )}
          </strong>
        </div>
        <div className="kpi">
          <span className="micro">PASSED</span>
          <strong>
            {d.passed}/{d.total}
          </strong>
        </div>
        <div className="kpi">
          <span className="micro">LAST RUN</span>
          <strong className="small">{when(d.ranAt)}</strong>
        </div>
        <div className="kpi">
          <button className="ghost" disabled={run.isPending} onClick={() => run.mutate()}>
            <RefreshCw size={15} className={run.isPending ? "spin" : ""} />{" "}
            {run.isPending ? "Running…" : "Re-run eval"}
          </button>
        </div>
      </div>
      {h.length > 0 && (
        <>
          <h2 className="section-title">Accuracy over time</h2>
          <div
            className="trend"
            role="img"
            aria-label={`Verified accuracy across ${h.length} runs, latest ${Math.round(d.passRate)} percent`}
          >
            {h.map((p) => (
              <div key={p.ranAt} className="trend-col" title={`${when(p.ranAt)}: ${p.passRate}%`}>
                <span style={{ height: `${p.passRate}%` }} />
                <small>{p.ranAt.slice(5, 10)}</small>
              </div>
            ))}
          </div>
          <table className="visually-hidden">
            <caption>Accuracy by run</caption>
            <tbody>
              {h.map((p) => (
                <tr key={p.ranAt}>
                  <td>{when(p.ranAt)}</td>
                  <td>{p.passRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p className="micro">
        Run the suite after every corpus change so a quiet regression is caught early. It checks
        known questions, refusal behaviour and three deliberate coverage gaps.
      </p>
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={failedOnly}
          onChange={(e) => setFailedOnly(e.target.checked)}
        />{" "}
        Show failing cases only ({d.total - d.passed})
      </label>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Question</th>
              <th>Expected</th>
              <th>Actual</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.question}
                  {r.origin === "flag" && <span className="neutral-badge"> from flag</span>}
                </td>
                <td className="mono">{r.expected}</td>
                <td className="mono">{r.actual}</td>
                <td>
                  <span className={r.passed ? "pass" : "fail"}>{r.passed ? "Pass" : "Fail"}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className="muted">No failing cases in this run.</p>}
    </div>
  );
}

export function UsersPanel() {
  const users = useQuery({ queryKey: ["users"], queryFn: api.getUsers });
  const client = useQueryClient();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const [invite, setInvite] = useState(false);
  const [confirm, setConfirm] = useState<{
    u: AdminUser;
    role?: UserRole;
    status?: AdminUser["status"];
  } | null>(null);
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["users"] });
    await client.invalidateQueries({ queryKey: ["audit"] });
  };
  const update = useMutation({
    mutationFn: (v: { id: string; role?: UserRole; status?: "active" | "suspended" }) =>
      api.updateUser(v.id, {
        ...(v.role ? { role: v.role } : {}),
        ...(v.status ? { status: v.status } : {}),
      }),
    onSuccess: async () => {
      setConfirm(null);
      await refresh();
    },
  });
  const inv = useMutation({
    mutationFn: api.inviteUser,
    onSuccess: async () => {
      setInvite(false);
      await refresh();
    },
  });
  const list = useMemo(
    () =>
      (users.data ?? []).filter(
        (u) =>
          (role === "all" || u.role === role) &&
          (status === "all" || u.status === status) &&
          (!q.trim() ||
            `${u.name} ${u.email} ${u.institution}`.toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [users.data, q, role, status],
  );
  if (users.isLoading) return <Loading label="Loading users…" />;
  if (users.isError) return <ErrorState error={users.error} retry={() => users.refetch()} />;
  const risky = (u: AdminUser, r?: UserRole, s?: string) =>
    r === "admin" || s === "suspended" || (u.role === "admin" && r !== undefined);
  return (
    <div>
      <div className="admin-filters" role="search">
        <input
          aria-label="Search users"
          placeholder="Search name, email or institution"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="all">All roles</option>
          <option value="student">Students</option>
          <option value="lecturer">Lecturers</option>
          <option value="admin">Admins</option>
        </select>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">Any status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
        <button className="ghost" onClick={() => setInvite(true)}>
          <UserPlus size={15} /> Invite user
        </button>
      </div>
      <p className="micro">
        {list.length} of {users.data?.length ?? 0} users. Admin access is powerful: role and
        suspension changes are confirmed and recorded in the audit log.
      </p>
      <div className="table-scroll">
        <table className="data-table stack-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Institution</th>
              <th>Role</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id}>
                <td data-label="Name">
                  {u.name}
                  <br />
                  <span className="micro">
                    {u.email}
                    {u.phoneNumber ? ` · ${u.phoneNumber}` : ""}
                  </span>
                </td>
                <td data-label="Institution">{u.institution}</td>
                <td data-label="Role">
                  <select
                    aria-label={`Role for ${u.name}`}
                    value={u.role}
                    onChange={(e) => {
                      const r = e.target.value as UserRole;
                      if (risky(u, r)) setConfirm({ u, role: r });
                      else update.mutate({ id: u.id, role: r });
                    }}
                  >
                    <option value="student">Student</option>
                    <option value="lecturer">Lecturer</option>
                    <option value="admin">Admin</option>
                  </select>
                </td>
                <td data-label="Status">
                  <button
                    className="ghost"
                    onClick={() => {
                      const s = u.status === "active" ? "suspended" : "active";
                      if (risky(u, undefined, s)) setConfirm({ u, status: s });
                      else update.mutate({ id: u.id, status: s });
                    }}
                  >
                    {u.status === "active" ? "Active · Suspend" : "Suspended · Restore"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && <p className="muted">No users match.</p>}
      {update.isError && (
        <p role="alert" className="form-error">
          {update.error.message}
        </p>
      )}
      {confirm && (
        <Modal title="Confirm this change" onClose={() => setConfirm(null)}>
          <p>
            {confirm.role
              ? `Change ${confirm.u.name} to ${confirm.role}?`
              : confirm.status === "suspended"
                ? `Suspend ${confirm.u.name}? They will lose access until restored.`
                : `Restore ${confirm.u.name}?`}
          </p>
          {update.isError && (
            <p role="alert" className="form-error">
              {update.error.message}
            </p>
          )}
          <button
            className="ink-button"
            disabled={update.isPending}
            onClick={() =>
              update.mutate({
                id: confirm.u.id,
                ...(confirm.role ? { role: confirm.role } : {}),
                ...(confirm.status ? { status: confirm.status } : {}),
              })
            }
          >
            Confirm
          </button>
        </Modal>
      )}
      {invite && (
        <Modal title="Invite a user" onClose={() => setInvite(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              inv.mutate({
                name: String(f.get("name")),
                email: String(f.get("email")),
                role: String(f.get("role")) as UserRole,
                institution: String(f.get("inst")),
              });
            }}
          >
            <label>
              Full name
              <input name="name" required />
            </label>
            <label>
              Email
              <input name="email" type="email" required />
            </label>
            <div className="form-row">
              <label>
                Role
                <select name="role">
                  <option value="student">Student</option>
                  <option value="lecturer">Lecturer</option>
                  <option value="admin">Admin</option>
                </select>
              </label>
              <label>
                Institution
                <input name="inst" placeholder="e.g. University of Nairobi" />
              </label>
            </div>
            <p className="micro">{ADMIN_API_LIVE ? "Creates an account invitation and records an audit entry." : "Offline preview: no email is sent."}</p>
            {inv.isError && (
              <p role="alert" className="form-error">
                {inv.error.message}
              </p>
            )}
            <button className="ink-button" disabled={inv.isPending}>
              {inv.isPending ? "Inviting…" : "Send invite"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function PaymentsPanel() {
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const data = useQuery({
    queryKey: ["admin-payments", statusFilter, search],
    queryFn: () => api.getAdminPayments({ status: statusFilter, q: search }),
  });
  const summary = data.data?.summary;
  const rows = data.data?.payments ?? [];

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {summary && (
        <div className="kpi-strip">
          <div className="kpi">
            <span className="micro">TOTAL REVENUE</span>
            <strong>KES {summary.totalRevenueKes.toLocaleString()}</strong>
            <span className="micro">{summary.confirmedCount} completed</span>
          </div>
          <div className="kpi">
            <span className="micro">ACTIVE PAID PASSES</span>
            <strong>{summary.activePaidPasses}</strong>
            <span className="micro">Exam, Semester &amp; Pro</span>
          </div>
          <div className="kpi">
            <span className="micro">PENDING</span>
            <strong>{summary.pendingCount}</strong>
            <span className="micro">Awaiting M-Pesa PIN</span>
          </div>
          <div className="kpi">
            <span className="micro">FAILED / CANCELLED</span>
            <strong>{summary.failedCount}</strong>
            <span className="micro">Timed out or cancelled</span>
          </div>
        </div>
      )}

      <div className="admin-filters">
        <input
          type="search"
          placeholder="Search student, email, phone, or M-Pesa receipt…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All statuses</option>
          <option value="completed">Completed</option>
          <option value="pending">Pending</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      {data.isLoading && <p className="micro">Loading payments…</p>}
      {data.isError && (
        <p role="alert" className="form-error">
          {data.error.message}
        </p>
      )}
      {!data.isLoading && !rows.length && (
        <div className="empty-state">
          <h2>No payments found</h2>
          <p>M-Pesa checkout attempts will appear here automatically.</p>
        </div>
      )}
      {rows.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Phone</th>
                <th>Plan</th>
                <th>Amount</th>
                <th>Receipt</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((tx) => (
                <tr key={tx.checkoutId}>
                  <td data-label="Student">
                    {tx.userName}
                    <br />
                    <span className="micro">{tx.userEmail}</span>
                  </td>
                  <td data-label="Phone" className="mono">
                    {tx.phoneNumber}
                  </td>
                  <td data-label="Plan">{tx.planId}</td>
                  <td data-label="Amount" className="mono">
                    KES {tx.amountKes}
                  </td>
                  <td data-label="Receipt" className="mono">
                    {tx.receipt ?? "—"}
                  </td>
                  <td data-label="Status">
                    <span className="neutral-badge">{tx.status}</span>
                  </td>
                  <td data-label="Date" className="micro">
                    {tx.createdAt ? tx.createdAt.slice(0, 16).replace("T", " ") : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function UsagePanel() {
  const u = useQuery({ queryKey: ["usage"], queryFn: api.getUsage });
  const s = useQuery({ queryKey: ["usage-settings"], queryFn: api.getUsageSettings });
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (p: Partial<UsageSettings>) => api.updateUsageSettings(p),
    onSuccess: async (d) => {
      client.setQueryData(["usage-settings"], d);
      await client.invalidateQueries({ queryKey: ["usage"] });
      await client.invalidateQueries({ queryKey: ["audit"] });
    },
  });
  if (u.isLoading || s.isLoading) return <Loading label="Loading usage…" />;
  if (u.isError) return <ErrorState error={u.error} retry={() => u.refetch()} />;
  const d = u.data;
  const set = s.data;
  if (!d || !set) return null;
  const max = Math.max(...d.daily.map((x) => x.queries));
  const total = d.daily.reduce((n, x) => n + x.queries, 0);
  const over = d.budgetUsedPct >= set.alertThresholdPct;
  return (
    <div>
      {over && (
        <p className="admin-notice" role="status">
          <AlertTriangle size={18} /> Spend is at {d.budgetUsedPct}% of today's KES{" "}
          {set.dailyBudgetKes} budget (alert at {set.alertThresholdPct}%).
        </p>
      )}
      <div className="kpi-strip">
        <div className="kpi">
          <span className="micro">QUERIES (14 DAYS)</span>
          <strong>{total}</strong>
        </div>
        <div className="kpi">
          <span className="micro">CACHE HIT RATE</span>
          <strong>{d.cacheHitRate}%</strong>
        </div>
        <div className="kpi">
          <span className="micro">EST. AI COST SAVED</span>
          <strong>KES {d.estimatedSavingsKes}</strong>
        </div>
        <div className="kpi">
          <span className="micro">SPEND TODAY</span>
          <strong>KES {d.spendTodayKes}</strong>
        </div>
      </div>
      <h2 className="section-title">Today's budget</h2>
      <div
        className="gauge"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, d.budgetUsedPct)}
        aria-label="Share of today's AI budget used"
      >
        <span
          className={over ? "over" : ""}
          style={{ width: `${Math.min(100, d.budgetUsedPct)}%` }}
        />
      </div>
      <p className="micro">
        KES {d.spendTodayKes} of KES {set.dailyBudgetKes} ({d.budgetUsedPct}%)
      </p>
      <h2 className="section-title">Limits and alerts</h2>
      <form
        className="settings-grid"
        key={JSON.stringify(set)}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          save.mutate({
            dailyBudgetKes: Number(f.get("b")),
            alertThresholdPct: Number(f.get("a")),
            studentDailyLimit: Number(f.get("s")),
            lecturerDailyLimit: Number(f.get("l")),
          });
        }}
      >
        <label>
          Daily AI budget (KES)
          <input name="b" type="number" min="100" step="100" defaultValue={set.dailyBudgetKes} />
        </label>
        <label>
          Alert at (% of budget)
          <input name="a" type="number" min="10" max="100" defaultValue={set.alertThresholdPct} />
        </label>
        <label>
          Free-tier student credits per day
          <input name="s" type="number" min="1" defaultValue={set.studentDailyLimit} />
        </label>
        <label>
          Lecturer questions per day
          <input name="l" type="number" min="1" defaultValue={set.lecturerDailyLimit} />
        </label>
        <button className="ink-button" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save limits"}
        </button>
      </form>
      {save.isError && (
        <p role="alert" className="form-error">
          {save.error.message}
        </p>
      )}
      <h2 className="section-title">Daily query volume</h2>
      <div className="daily-bars" role="img" aria-label="Daily query volume with cached share">
        {d.daily.map((x) => (
          <div
            key={x.date}
            className="daily-col"
            title={`${x.date}: ${x.queries} queries, ${x.cached} cached`}
          >
            <span className="cached" style={{ height: `${(x.cached / max) * 100}%` }} />
            <span
              className="fresh"
              style={{ height: `${((x.queries - x.cached) / max) * 100}%` }}
            />
            <small>{x.date.slice(8)}</small>
          </div>
        ))}
      </div>
      <p className="micro">
        Dark = cached answers (no model call), light = fresh.
      </p>
      <h2 className="section-title">Per-user usage today</h2>
      <table className="data-table">
        <thead>
          <tr>
            <th>User</th>
            <th>Used today</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {d.rateLimits.map((r) => (
            <tr key={r.userId}>
              <td>{r.name}</td>
              <td className="mono">
                {r.used}/{r.limit}
              </td>
              <td>{r.used / r.limit > 0.85 ? "Near limit" : "OK"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function InstitutionsPanel() {
  const inst = useQuery({ queryKey: ["institutions"], queryFn: api.getInstitutions });
  const client = useQueryClient();
  const [edit, setEdit] = useState<Institution | null>(null);
  const save = useMutation({
    mutationFn: (v: {
      id: string;
      plan: Institution["plan"];
      status: Institution["status"];
      seatLimit: number;
    }) => api.updateInstitution(v.id, { plan: v.plan, status: v.status, seatLimit: v.seatLimit }),
    onSuccess: async () => {
      setEdit(null);
      await client.invalidateQueries({ queryKey: ["institutions"] });
      await client.invalidateQueries({ queryKey: ["audit"] });
    },
  });
  if (inst.isLoading) return <Loading label="Loading institutions…" />;
  if (inst.isError) return <ErrorState error={inst.error} retry={() => inst.refetch()} />;
  return (
    <div>
      <p className="micro">
        Each institution has its own seat limit and plan. Pausing one stops its members from using
        the tutor.
      </p>
      <div className="table-scroll">
        <table className="data-table institutions-table">
          <thead>
            <tr>
              <th>Institution</th>
              <th>Plan</th>
              <th>Seats</th>
              <th>Queries (30 days)</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {inst.data?.map((i) => {
              const used = i.students + i.lecturers;
              return (
                <tr key={i.id}>
                  <td data-label="Institution">
                    {i.name}
                    {i.contact && (
                      <>
                        <br />
                        <span className="micro">{i.contact}</span>
                      </>
                    )}
                  </td>
                  <td data-label="Plan">{i.plan}</td>
                  <td data-label="Seats">
                    <div className="gauge small" aria-hidden>
                      <span
                        className={used / i.seatLimit > 0.9 ? "over" : ""}
                        style={{ width: `${Math.min(100, (used / i.seatLimit) * 100)}%` }}
                      />
                    </div>
                    <span className="mono">
                      {used}/{i.seatLimit}
                    </span>{" "}
                    <span className="micro">
                      ({i.students} students, {i.lecturers} lecturers)
                    </span>
                  </td>
                  <td data-label="Queries (30d)" className="mono">
                    {i.queries30d.toLocaleString()}
                  </td>
                  <td data-label="Status">
                    <span className="neutral-badge">{i.status}</span>
                  </td>
                  <td className="institutions-action">
                    <button className="ghost" onClick={() => setEdit(i)}>
                      Edit
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {edit && (
        <Modal title={`Edit ${edit.name}`} onClose={() => setEdit(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              save.mutate({
                id: edit.id,
                plan: String(f.get("plan")) as Institution["plan"],
                status: String(f.get("status")) as Institution["status"],
                seatLimit: Number(f.get("seats")),
              });
            }}
          >
            <div className="form-row">
              <label>
                Plan
                <select name="plan" defaultValue={edit.plan}>
                  <option value="free">Free</option>
                  <option value="pilot">Pilot</option>
                  <option value="campus">Campus</option>
                </select>
              </label>
              <label>
                Status
                <select name="status" defaultValue={edit.status}>
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                </select>
              </label>
            </div>
            <label>
              Seat limit
              <input name="seats" type="number" min="1" required defaultValue={edit.seatLimit} />
            </label>
            {save.isError && (
              <p role="alert" className="form-error">
                {save.error.message}
              </p>
            )}
            <button className="ink-button" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function AuditPanel() {
  const log = useQuery({ queryKey: ["audit"], queryFn: api.getAuditLog });
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const kinds = useMemo(
    () => [...new Set((log.data ?? []).map((a) => a.action.split(".")[0] ?? ""))],
    [log.data],
  );
  const list = useMemo(
    () =>
      (log.data ?? []).filter(
        (a) =>
          (kind === "all" || a.action.startsWith(`${kind}.`)) &&
          (!q.trim() ||
            `${a.actor} ${a.target} ${a.detail}`.toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [log.data, q, kind],
  );
  if (log.isLoading) return <Loading label="Loading audit log…" />;
  if (log.isError) return <ErrorState error={log.error} retry={() => log.refetch()} />;
  function exportCsv() {
    const esc = (v: string) => `"${v.replaceAll('"', '""')}"`;
    const csv = [
      "time,actor,action,target,detail",
      ...list.map((a) => [a.at, a.actor, a.action, a.target, a.detail].map(esc).join(",")),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "onus-audit-log.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div>
      <div className="admin-filters" role="search">
        <input
          aria-label="Search the audit log"
          placeholder="Search actor, target or detail"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select aria-label="Action type" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="all">All actions</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <button className="ghost" disabled={!list.length} onClick={exportCsv}>
          <Download size={15} /> Export CSV
        </button>
      </div>
      <p className="micro">
        Immutable server-side record of administrative and moderation actions.
      </p>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>Action</th>
              <th>Target</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.id}>
                <td className="mono">{when(a.at)}</td>
                <td>{a.actor}</td>
                <td className="mono">{a.action}</td>
                <td>{a.target}</td>
                <td>{a.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && <p className="muted">No matching entries.</p>}
    </div>
  );
}
