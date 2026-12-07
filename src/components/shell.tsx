import { Suspense, useState } from "react";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  MessageSquare,
  BookOpen,
  ShieldCheck,
  PanelLeftClose,
  Menu,
  Trash2,
  ChevronUp,
  LogOut,
  X,
} from "lucide-react";
import { api, USE_MOCK_API } from "@/services/api";
import { chatQuery } from "@/lib/onus";
import { useAuth } from "./auth";
import { Disclaimer, Mark, Loading } from "./common";
export function AppShell() {
  const { user, setUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [profile, setProfile] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const chats = useQuery(chatQuery);
  async function signout() {
    setBusy(true);
    try {
      await api.logout();
      setUser(null);
      await navigate({ to: "/login" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not sign out.");
    } finally {
      setBusy(false);
    }
  }
  async function switchRole() {
    setBusy(true);
    try {
      setUser(await api.switchDemoRole(user?.role === "admin" ? "student" : "admin"));
      setProfile(false);
      await navigate({ to: "/app", search: { q: "" } });
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    try {
      await api.deleteChat(id);
      await client.invalidateQueries({ queryKey: ["chats"] });
      if (pathname.endsWith(id)) await navigate({ to: "/app", search: { q: "" } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete session.");
    }
  }
  return (
    <div className={`workspace ${collapsed ? "rail-collapsed" : ""}`}>
      <div className="mobile-top">
        <button className="icon-button" aria-label="Open sidebar" onClick={() => setOpen(true)}>
          <Menu size={20} />
        </button>
        <Link to="/app" search={{ q: "" }}>
          <Mark size={22} /> onus
        </Link>
        {USE_MOCK_API && <span className="demo-badge">Demo Corpus Active</span>}
      </div>
      {open && (
        <button
          className="sidebar-backdrop"
          aria-label="Close sidebar overlay"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={`sidebar ${open ? "is-open" : ""}`}>
        <div className="sidebar-brand">
          <Link to="/" className="brand">
            <Mark />
            onus
          </Link>
          <button
            className="icon-button desktop-collapse"
            aria-label="Collapse sidebar"
            onClick={() => setCollapsed(!collapsed)}
          >
            <PanelLeftClose size={18} />
          </button>
          <button
            className="icon-button mobile-close"
            aria-label="Close sidebar"
            onClick={() => setOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        <Link
          className="ghost new-query"
          to="/app"
          search={{ q: "" }}
          onClick={() => setOpen(false)}
        >
          <Plus size={18} />
          New Study Query
        </Link>
        <nav aria-label="Workspace">
          <Link
            to="/app"
            search={{ q: "" }}
            activeOptions={{ exact: true }}
            className="nav-item"
            activeProps={{ className: "nav-item active" }}
            onClick={() => setOpen(false)}
          >
            <MessageSquare size={18} />
            Tutor Workspace
          </Link>
          <Link
            to="/app/briefs"
            search={{ unit: "all", q: "", case: "" }}
            className="nav-item"
            activeProps={{ className: "nav-item active" }}
            onClick={() => setOpen(false)}
          >
            <BookOpen size={18} />
            Case Briefs
          </Link>
          {user?.role === "admin" && (
            <Link
              to="/app/admin"
              search={{ tab: "documents" }}
              className="nav-item"
              activeProps={{ className: "nav-item active" }}
              onClick={() => setOpen(false)}
            >
              <ShieldCheck size={18} />
              Admin Review
            </Link>
          )}
        </nav>
        <div className="sessions">
          <p className="sidebar-label">Recent Sessions</p>
          {chats.isLoading ? (
            <p className="micro">Loading sessions…</p>
          ) : chats.isError ? (
            <button className="ghost" onClick={() => chats.refetch()}>
              Retry history
            </button>
          ) : !chats.data?.length ? (
            <div className="history-empty">
              <MessageSquare size={18} />
              <p>
                Your next question starts
                <br />a new chapter.
              </p>
            </div>
          ) : (
            ["Today", "Earlier"].map((group) => {
              const list =
                chats.data?.filter(
                  (s) =>
                    (new Date(s.updatedAt).toDateString() === new Date().toDateString()) ===
                    (group === "Today"),
                ) ?? [];
              return list.length ? (
                <div key={group}>
                  <p className="micro session-group">{group}</p>
                  {list.map((s) => (
                    <div className="session-link" key={s.id}>
                      <Link to="/app/chat/$id" params={{ id: s.id }} onClick={() => setOpen(false)}>
                        {s.title}
                      </Link>
                      <button
                        className="icon-button"
                        aria-label={`Delete ${s.title}`}
                        onClick={() => remove(s.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null;
            })
          )}
        </div>
        <div className="sidebar-bottom">
          {profile && (
            <div className="profile-popover">
              <p>{user?.email}</p>
              <span className="micro">
                {user?.role === "admin" ? "Administrator" : "Student"} profile
              </span>
              {USE_MOCK_API && (
                <button disabled={busy} className="ghost" onClick={switchRole}>
                  Switch to {user?.role === "admin" ? "Student" : "Admin"} view
                </button>
              )}
              <button className="ghost" onClick={signout} disabled={busy}>
                <LogOut size={15} />
                Sign out
              </button>
            </div>
          )}
          <button
            className="profile-button"
            onClick={() => setProfile(!profile)}
            aria-expanded={profile}
          >
            <span className="avatar">
              {user?.fullName
                .split(" ")
                .map((n) => n[0])
                .slice(0, 2)
                .join("")}
            </span>
            <span>
              <span>{user?.fullName}</span>
              <small>
                {user?.studyLevel === "KSL_ATP"
                  ? "KSL ATP"
                  : user?.studyLevel.replace("LLB_", "LLB Year ")}
              </small>
            </span>
            <ChevronUp size={14} />
          </button>
          <p className="sidebar-caption">Study aid, not legal advice.</p>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
        </div>
      </aside>
      <main className="app-main">
        {collapsed && (
          <button
            className="expand-sidebar icon-button"
            aria-label="Expand sidebar"
            onClick={() => setCollapsed(false)}
          >
            <Menu size={18} />
          </button>
        )}
        <div className="workspace-top">
          <span className="micro">A LITTLE CLARITY. A STRONGER FOUNDATION.</span>
          {USE_MOCK_API && <span className="demo-badge">Demo Corpus Active</span>}
        </div>
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
        <footer className="app-footer">
          <Disclaimer />
          <span className="micro">The burden of proof is on the source.</span>
        </footer>
      </main>
    </div>
  );
}
