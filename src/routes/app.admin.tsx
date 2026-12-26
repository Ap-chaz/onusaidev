import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  FileText,
  Flag,
  ShieldCheck,
  Users,
  BarChart3,
  CreditCard,
  LayoutDashboard,
  Gauge,
  Building2,
  ScrollText,
  LibraryBig,
  Globe2,
} from "lucide-react";
import { useAuth } from "@/components/auth";
import { Modal } from "@/components/common";
import { api, AUTH_API_LIVE } from "@/services/api";
import { pageHead } from "@/lib/onus";
import type { DocumentMetadataRequest } from "@/types/api";
import { FlagQueue } from "@/components/admin/flag-queue";
import {
  AuditPanel,
  EvalPanel,
  InstitutionsPanel,
  OverviewPanel,
  PaymentsPanel,
  SyncLog,
  UsagePanel,
  UsersPanel,
} from "@/components/admin/panels";
import { CorpusPanel } from "@/components/admin/corpus";
import { ReviewedAnswersPanel } from "@/components/admin/reviewed-answers-panel";
import { ConnectAdminPanel } from "@/components/admin/connect-admin-panel";
import { LibraryManagement } from "@/components/library/admin/library-management";
const TABS = [
  "overview",
  "reviewed",
  "library",
  "documents",
  "flags",
  "connect",
  "eval",
  "users",
  "payments",
  "usage",
  "institutions",
  "audit",
] as const;
type AdminTab = (typeof TABS)[number];
export const Route = createFileRoute("/app/admin")({
  validateSearch: (s: Record<string, unknown>): { tab: AdminTab } => ({
    tab: (TABS as readonly string[]).includes(String(s["tab"]))
      ? (String(s["tab"]) as AdminTab)
      : "overview",
  }),
  head: () => pageHead("Admin Review"),
  component: Admin,
});
function Admin() {
  const { user } = useAuth();
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [add, setAdd] = useState(false);
  const client = useQueryClient();
  const create = useMutation({
    mutationFn: api.addDocument,
    onSuccess: async () => {
      setAdd(false);
      await client.invalidateQueries({ queryKey: ["documents"] });
      await client.invalidateQueries({ queryKey: ["audit"] });
    },
  });
  function submitDocument(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    create.mutate({
      title: String(f.get("title")),
      type: String(f.get("type")) as DocumentMetadataRequest["type"],
      unitId: String(f.get("unit")),
      citation: String(f.get("citation")),
      courtOrBody: String(f.get("body")),
      year: Number(f.get("year")),
      licenceNote: String(f.get("licence")),
      sourceUrl: String(f.get("url")),
    });
  }
  if (user?.role !== "admin")
    return (
      <div className="empty-state">
        <ShieldCheck size={30} />
        <h1>Administrator access only</h1>
        <p>
          This review space is reserved for the corpus team.
          {!AUTH_API_LIVE && " Use the demo role switcher to explore it."}
        </p>
        <Link to="/app" search={{ q: "" }} className="ghost">
          Return to Tutor
        </Link>
      </div>
    );
  return (
    <div className="page-content admin-page">
      <span className="eyebrow">CARE FOR THE CORPUS</span>
      <div className="admin-title">
        <div>
          <h1>Admin Console</h1>
          <p className="muted">Good answers begin with well-kept sources.</p>
        </div>
        <span className="neutral-badge">Administrator</span>
      </div>
      <div className="admin-toolbar">
        <div className="segmented tabs" role="tablist" aria-label="Admin sections">
          {(
            [
              ["overview", "Overview", LayoutDashboard],
              ["reviewed", "Drafts & Review", ShieldCheck],
              ["library", "Learning Vault", LibraryBig],
              ["documents", "Corpus & Licensing", FileText],
              ["flags", "Flagged Answers", Flag],
              ["connect", "Onus Connect", Globe2],
              ["eval", "Evaluation", Gauge],
              ["users", "Users & Roles", Users],
              ["payments", "Payments", CreditCard],
              ["usage", "Usage & Cost", BarChart3],
              ["institutions", "Institutions", Building2],
              ["audit", "Audit Log", ScrollText],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? "selected" : ""}
              onClick={() => navigate({ search: { tab: id } })}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>
        {tab === "documents" && (
          <button className="ghost" onClick={() => setAdd(true)}>
            <Plus size={16} />
            Ingest New Document
          </button>
        )}
      </div>
      {tab === "overview" && <OverviewPanel />}
      {tab === "reviewed" && <ReviewedAnswersPanel />}
      {tab === "library" && <LibraryManagement />}
      {tab === "flags" && <FlagQueue allowEval />}
      {tab === "connect" && <ConnectAdminPanel />}
      {tab === "eval" && <EvalPanel />}
      {tab === "users" && <UsersPanel />}
      {tab === "payments" && <PaymentsPanel />}
      {tab === "usage" && <UsagePanel />}
      {tab === "institutions" && <InstitutionsPanel />}
      {tab === "audit" && <AuditPanel />}
      {tab === "documents" && (
        <>
          <CorpusPanel />
          <SyncLog />
        </>
      )}
      {add && (
        <Modal title="Add document metadata" onClose={() => setAdd(false)}>
          <p className="muted">Record a legal source for review and indexing in the corpus.</p>
          <form onSubmit={submitDocument}>
            <label>
              Title
              <input name="title" required />
            </label>
            <div className="form-row">
              <label>
                Type
                <select name="type">
                  <option value="statute">Statute</option>
                  <option value="case">Case</option>
                  <option value="constitution">Constitution</option>
                  <option value="theory">Theory / Doctrine</option>
                </select>
              </label>
              <label>
                Unit
                <select name="unit">
                  <option value="torts">Law of Torts</option>
                  <option value="contract">Law of Contract</option>
                  <option value="social-foundations">Social Foundations of Law</option>
                  <option value="constitutional">Constitutional Law</option>
                  <option value="legal-systems">Legal Systems and Methods</option>
                  <option value="criminal">Criminal Law</option>
                </select>
              </label>
            </div>
            <label>
              Citation
              <input name="citation" required placeholder="e.g. Cap. 23, s. 2(1)" />
            </label>
            <div className="form-row">
              <label>
                Court / body
                <input name="body" required />
              </label>
              <label>
                Year
                <input
                  name="year"
                  type="number"
                  min="1800"
                  max="2100"
                  required
                  defaultValue="2026"
                />
              </label>
            </div>
            <label>
              Official source URL
              <input name="url" type="url" required placeholder="https://new.kenyalaw.org/..." />
            </label>
            <label>
              Licence note
              <input name="licence" required placeholder="Licence or educational use terms" />
            </label>
            <label>
              Raw text / PDF <span className="muted">(picker preview only)</span>
              <input name="file" type="file" accept=".pdf,.txt" />
            </label>
            <p className="micro">
              The selected file is not uploaded or retained. Only the metadata above is added.
            </p>
            {create.isError && (
              <p role="alert" className="form-error">
                {create.error.message}
              </p>
            )}
            <button className="ink-button" disabled={create.isPending}>
              {create.isPending ? "Adding…" : "Add for review"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
