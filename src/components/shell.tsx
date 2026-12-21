import { Suspense, useEffect, useState } from "react";
import { getEffectiveCreditTotals } from "@/lib/credits";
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
  PenLine,
  Layers,
  Users,
  Bookmark,
  GraduationCap,
  Settings,
  Sparkles,
  Wifi,
  Gavel,
  LibraryBig,
  Globe2,
} from "lucide-react";
import { api, AUTH_API_LIVE, USE_MOCK_API } from "@/services/api";
import { chatQuery } from "@/lib/onus";
import type { UserRole } from "@/types/api";
import { useAuth } from "./auth";
import { MpesaModal } from "./settings/mpesa-modal";
import { Disclaimer, Mark, Loading } from "./common";
import { JurisdictionPill } from "./layout/jurisdiction";
import { LowDataSync, usePrefs } from "./prefs";

const ROLES: { id: UserRole; label: string }[] = [
  { id: "student", label: "Student" },
  { id: "lecturer", label: "Lecturer" },
  { id: "admin", label: "Admin" },
];
const roleLabel = (r?: UserRole) => ROLES.find((x) => x.id === r)?.label ?? "Student";

export function AppShell() {
  const { user, setUser } = useAuth();
  const { t, lang, setLang, lowData, setLowData } = usePrefs();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [profile, setProfile] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const [paywallPlan, setPaywallPlan] = useState<
    "topup_15" | "exam_pass" | "semester_pass" | "annual_pro" | null
  >(null);

  useEffect(() => {
    const onCredits = () => setPaywallPlan("exam_pass");
    window.addEventListener("onus:insufficient-credits", onCredits);
    return () => window.removeEventListener("onus:insufficient-credits", onCredits);
  }, []);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const chats = useQuery({ ...chatQuery, enabled: Boolean(user) });
  const close = () => setOpen(false);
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
  async function switchRole(role: UserRole) {
    setBusy(true);
    try {
      setUser(await api.switchDemoRole(role));
      setProfile(false);
      await navigate({ to: "/app", search: { q: "" } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not switch role.");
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
      <LowDataSync />
      <div className="mobile-top">
        <button className="icon-button" aria-label="Open sidebar" onClick={() => setOpen(true)}>
          <Menu size={20} />
        </button>
        <Link to="/app" search={{ q: "" }}>
          <Mark size={22} /> onus
        </Link>
        <Link to="/app/pricing" className="header-pricing-link">
          Pricing
        </Link>
        {USE_MOCK_API && <span className="demo-badge">{t("demo")}</span>}
      </div>
      {open && (
        <button className="sidebar-backdrop" aria-label="Close sidebar overlay" onClick={close} />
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
          <button className="icon-button mobile-close" aria-label="Close sidebar" onClick={close}>
            <X size={18} />
          </button>
        </div>
        <Link className="ghost new-query" to="/app" search={{ q: "" }} onClick={close}>
          <Plus size={18} />
          {t("nav.new")}
        </Link>
        <nav aria-label="Workspace">
          <Link
            to="/app"
            search={{ q: "" }}
            activeOptions={{ exact: true }}
            className="nav-item"
            activeProps={{ className: "nav-item active" }}
            onClick={close}
          >
            <MessageSquare size={18} />
            {t("nav.tutor")}
          </Link>
          <Link
            to="/app/briefs"
            search={{ tab: "lists", unit: "all", q: "", case: "", node: "" }}
            className="nav-item"
            activeProps={{ className: "nav-item active" }}
            onClick={close}
          >
            <BookOpen size={18} />
            {t("nav.briefs")}
          </Link>
          <Link
            to="/app/practice"
            search={{ tab: "irac", unit: "all", paper: "" }}
            className="nav-item"
            activeProps={{ className: "nav-item active" }}
            onClick={close}
          >
            <PenLine size={18} />
            {t("nav.practice")}
          </Link>
          <Link
            to="/app/moot"
            className="nav-item"
            activeProps={{ className: "nav-item active" }}
            onClick={close}
          >
            <Gavel size={18} />
            {t("nav.moot")}
          </Link>
          <Link
            to="/app/revision"
            search={{ tab: "cards" }}
            className="nav-item"
            activeProps={{ className: "nav-item active" }}
            onClick={close}
          >
            <Layers size={18} />
            {t("nav.revision")}
          </Link>
          <Link
            to="/app/groups"
            className="nav-item"
            activeProps={{ className: "nav-item active" }}
            onClick={close}
          >
            <Users size={18} />
            {t("nav.groups")}
          </Link>
          <Link
            to="/app/connect"
            search={{ tab: "rooms" }}
            className="nav-item"
            activeProps={{ className: "nav-item active" }}
            onClick={close}
          >
            <Globe2 size={18} />
            {t("nav.connect")}
          </Link>
          <Link
            to="/app/library"
            search={{ tab: "browse", unit: "", q: "" }}
            className="nav-item"
            activeProps={{ className: "nav-item active" }}
            onClick={close}
          >
            <LibraryBig size={18} />
            Academic Library
          </Link>
          <Link
            to="/app/saved"
            className="nav-item"
            activeProps={{ className: "nav-item active" }}
            onClick={close}
          >
            <Bookmark size={18} />
            {t("nav.saved")}
          </Link>
          {(user?.role === "lecturer" || user?.role === "admin") && (
            <Link
              to="/app/lecturer"
              search={{ tab: "assignments" }}
              className="nav-item"
              activeProps={{ className: "nav-item active" }}
              onClick={close}
            >
              <GraduationCap size={18} />
              {t("nav.lecturer")}
            </Link>
          )}
        </nav>
        <div className="sessions">
          <p className="sidebar-label">{t("nav.sessions")}</p>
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
                  <p className="micro session-group">
                    {t(group === "Today" ? "nav.today" : "nav.earlier")}
                  </p>
                  {list.map((s) => (
                    <div className="session-link" key={s.id}>
                      <Link to="/app/chat/$id" params={{ id: s.id }} onClick={close}>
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
          <div className="sidebar-toggles">
            <button
              className={`lowdata-toggle ${lowData ? "on" : ""}`}
              aria-pressed={lowData}
              onClick={() => setLowData(!lowData)}
              title="Low-Data Mode removes imagery and motion"
            >
              <Wifi size={13} />
              {t("side.lowdata")}:{" "}
              {lowData ? (lang === "sw" ? "Imewashwa" : "On") : lang === "sw" ? "Imezimwa" : "Off"}
            </button>
            <div className="lang-switch" role="group" aria-label="Language">
              {(["en", "sw"] as const).map((l) => (
                <button
                  key={l}
                  aria-pressed={lang === l}
                  className={lang === l ? "on" : ""}
                  onClick={() => setLang(l)}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          {profile && (
            <div className="profile-popover">
              <p>{user?.email}</p>
              <span className="micro">{roleLabel(user?.role)} profile</span>
              {user?.role === "admin" && (
                <Link
                  to="/app/admin"
                  search={{ tab: "overview" }}
                  className="ghost"
                  onClick={close}
                >
                  <ShieldCheck size={15} /> Admin console
                </Link>
              )}
              {USE_MOCK_API && !AUTH_API_LIVE && (
                <div className="role-switcher" role="group" aria-label="Demo role switcher">
                  {ROLES.map((r) => (
                    <button
                      key={r.id}
                      disabled={busy || user?.role === r.id}
                      className={user?.role === r.id ? "on" : ""}
                      aria-pressed={user?.role === r.id}
                      onClick={() => switchRole(r.id)}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              )}
              <Link
                to="/app/pricing"
                className="ghost"
                onClick={() => {
                  setProfile(false);
                  close();
                }}
              >
                <Sparkles size={15} />
                Plans &amp; Pricing (
                {user?.subscriptionTier === "semester_pass" ||
                user?.subscriptionTier === "semester_scholar"
                  ? "Semester Pass"
                  : user?.subscriptionTier === "exam_pass" ||
                      user?.subscriptionTier === "exam_crunch"
                    ? "Exam Pass"
                    : user?.subscriptionTier === "annual_pro" ||
                        user?.subscriptionTier === "institutional"
                      ? "Annual Pro"
                      : "Free"}
                )
              </Link>
              <Link
                to="/app/settings"
                className="ghost"
                onClick={() => {
                  setProfile(false);
                  close();
                }}
              >
                <Settings size={15} />
                {t("side.settings")}
              </Link>
              <button className="ghost" onClick={signout} disabled={busy}>
                <LogOut size={15} />
                {t("side.signout")}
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
                {roleLabel(user?.role)} ·{" "}
                {user?.studyLevel === "KSL_ATP"
                  ? "KSL ATP"
                  : user?.studyLevel.replace("LLB_", "LLB Year ")}
              </small>
            </span>
            <ChevronUp size={14} />
          </button>
          <p className="sidebar-caption">{t("side.caption")}</p>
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
          <span className="top-right">
            {user && (
              <Link to="/app/pricing" className="credits-pill" title="Daily Study Credits">
                {user.role === "admin"
                  ? "Credits: Unlimited"
                  : (() => {
                      const { remaining, limit } = getEffectiveCreditTotals(
                        user.dailyCreditsRemaining,
                        user.dailyCreditsLimit,
                        user.bonusCredits,
                      );
                      return `Credits: ${remaining} / ${limit} today`;
                    })()}
              </Link>
            )}
            <Link to="/app/pricing" className="header-pricing-link">
              Pricing
            </Link>
            {USE_MOCK_API && <span className="demo-badge">{t("demo")}</span>}
            <JurisdictionPill />
          </span>
        </div>
        {user &&
          (user.planTier ?? user.subscriptionTier) === "free" &&
          user.freeCreditsEligible === false && (
            <div className="device-credits-banner" role="note">
              <span>
                Free daily AI credits are already active on another account on this device. You can
                still use cached case briefs &amp; flashcards for free, or unlock 25 credits/day
                with a KES 150 Exam Pass.
              </span>
              <button
                type="button"
                className="ink-button"
                onClick={() => setPaywallPlan("exam_pass")}
              >
                Unlock 25 credits/day
              </button>
            </div>
          )}
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
        {paywallPlan && (
          <MpesaModal
            initial={paywallPlan}
            onClose={() => setPaywallPlan(null)}
            onPaid={async () => {
              setPaywallPlan(null);
              const [updated] = await Promise.all([
                api.me(),
                client.invalidateQueries({ queryKey: ["session"] }),
                client.invalidateQueries({ queryKey: ["billing-subscription"] }),
              ]);
              if (updated) setUser(updated);
            }}
          />
        )}
        <footer className="app-footer">
          <Disclaimer />
          <span className="micro">
            <a href="tel:+254714637437">+254 714 637 437</a> ·{" "}
            <a href="mailto:onusai.dev@gmail.com">onusai.dev@gmail.com</a> · Made with ❤️ by{" "}
            <a href="https://www.alvaninc.co.ke" target="_blank" rel="noopener noreferrer">
              AlvanInc
            </a>
          </span>
        </footer>
      </main>
    </div>
  );
}
