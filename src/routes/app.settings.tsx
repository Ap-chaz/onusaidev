import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, AUTH_API_LIVE } from "@/services/api";
import { pageHead } from "@/lib/onus";
import type { MpesaCheckoutRequest, StudyLevel, SubscriptionTier } from "@/types/api";
import { useAuth } from "@/components/auth";
import { Modal } from "@/components/common";
import { usePrefs } from "@/components/prefs";
import { PageHead } from "@/components/layout/tabs";
import { JurisdictionPill } from "@/components/layout/jurisdiction";
import { MpesaModal } from "@/components/settings/mpesa-modal";

export const Route = createFileRoute("/app/settings")({
  head: () => pageHead("Settings & Billing"),
  component: Settings,
});
const PLANS: { id: SubscriptionTier; name: string; price: string; blurb: string }[] = [
  { id: "free", name: "Free Starter", price: "KES 0", blurb: "4 daily study credits & cached briefs" },
  {
    id: "exam_pass",
    name: "7-Day Exam Pass",
    price: "KES 150 / 7 days",
    blurb: "25 daily credits, PDF notes, IRAC & Solo Moot access",
  },
  {
    id: "semester_pass",
    name: "120-Day Semester Pass",
    price: "KES 750 / 120 days",
    blurb: "25 daily credits, Onus Connect Pro & offline packs",
  },
  {
    id: "annual_pro",
    name: "KSL & Annual Pro",
    price: "KES 2,800 / 365 days",
    blurb: "40 daily credits, priority reasoning & KSL Bar prep",
  },
  {
    id: "institutional",
    name: "Law School Institutional Access",
    price: "Contact us",
    blurb: "Cohort analytics, assigned readings and lecturer endorsements",
  },
];
function Settings() {
  const { user, setUser } = useAuth();
  const client = useQueryClient();
  const { t, lang, setLang, lowData, setLowData } = usePrefs();
  const navigate = useNavigate();
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [pay, setPay] = useState<MpesaCheckoutRequest["plan"] | null>(null);
  const [del, setDel] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  async function saveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError("");
    setSaved("");
    try {
      const inst = f.get("institution");
      setUser(
        await api.updateProfile({
          fullName: String(f.get("name")),
          ...(typeof inst === "string" ? { institution: inst } : {}),
          studyLevel: String(f.get("level")) as StudyLevel,
        }),
      );
      setSaved("Profile saved.");
    } catch (er) {
      setError(er instanceof Error ? er.message : "Could not save.");
    }
  }
  async function exportData() {
    try {
      const data = await api.exportStudyData();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "onus-study-data.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (er) {
      setError(er instanceof Error ? er.message : "Could not export.");
    }
  }
  async function deleteAccount() {
    setBusy(true);
    try {
      await api.deleteAccount();
      setUser(null);
      await navigate({ to: "/" });
    } catch (er) {
      setError(er instanceof Error ? er.message : "Could not delete.");
      setBusy(false);
    }
  }
  return (
    <div className="page-content">
      <PageHead
        eyebrow="YOUR PREFERENCES"
        title={t("settings.heading")}
        desc="Profile, language, low-data mode, plans and your data rights."
      />
      {AUTH_API_LIVE && user.emailVerified === false && (
        <section className="settings-card">
          <h2>Email verification</h2>
          <p className="muted">
            Your email ({user.email}) is not verified yet. Verify it with the 6-digit OTP sent to
            your inbox.
          </p>
          <Link to="/verify-email" search={{ email: user.email }} className="ink-button">
            Verify email with OTP
          </Link>
        </section>
      )}
      <section className="settings-card">
        <h2>Profile &amp; preferences</h2>
        <form onSubmit={saveProfile}>
          <label>
            Full name
            <input name="name" defaultValue={user.fullName} required />
          </label>
          {!AUTH_API_LIVE && (
            <label>
              Institution
              <input name="institution" defaultValue={user.institution ?? ""} />
            </label>
          )}
          <label>
            Study level
            <select name="level" defaultValue="LLB_1">
              <option value="LLB_1">LLB Year 1</option>
            </select>
          </label>
          <div className="form-row">
            <label>
              Language
              <select value={lang} onChange={(e) => setLang(e.target.value as "en" | "sw")}>
                <option value="en">English</option>
                <option value="sw">Kiswahili</option>
              </select>
            </label>
            <label>
              Jurisdiction
              <span className="settings-jurisdiction">
                <JurisdictionPill />
              </span>
            </label>
          </div>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={lowData}
              onChange={(e) => setLowData(e.target.checked)}
            />{" "}
            <span>Low-Data Mode: hides imagery and animation, uses lightweight text layouts</span>
          </label>
          <button className="ink-button">Save profile</button>
          {saved && (
            <p role="status" className="form-notice">
              {saved}
            </p>
          )}
        </form>
      </section>
      <section className="settings-card">
        <h2>Subscription &amp; M-Pesa billing</h2>
        <div className="plan-grid">
          {PLANS.map((p) => (
            <article
              key={p.id}
              className={`plan ${user.subscriptionTier === p.id ? "current" : ""}`}
            >
              <h3>{p.name}</h3>
              <strong>{p.price}</strong>
              <p className="muted">{p.blurb}</p>
              {user.subscriptionTier === p.id ? (
                <span className="verified-badge">CURRENT PLAN</span>
              ) : p.id === "exam_pass" || p.id === "semester_pass" || p.id === "annual_pro" ? (
                <button
                  className="ghost"
                  onClick={() => setPay(p.id as MpesaCheckoutRequest["plan"])}
                >
                  Pay with M-Pesa
                </button>
              ) : p.id === "institutional" ? (
                <a className="ghost" href="mailto:onusai.dev@gmail.com">
                  Contact us
                </a>
              ) : null}
            </article>
          ))}
        </div>
      </section>
      <section className="settings-card">
        <h2>Kenya Data Protection Act 2019 controls</h2>
        <p className="muted">Download all study and account data Onus AI holds for you, or permanently delete your account.</p>
        <div className="answer-actions">
          <button className="ghost" onClick={exportData}>
            Download My Study Data (JSON)
          </button>
          <button className="ghost danger" onClick={() => setDel(true)}>
            Delete Account
          </button>
        </div>
      </section>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {pay && (
        <MpesaModal
          initial={pay}
          onClose={() => setPay(null)}
          onPaid={async () => {
            const [updated] = await Promise.all([
              api.me(),
              client.invalidateQueries({ queryKey: ["billing-subscription"] }),
            ]);
            if (updated) setUser(updated);
          }}
        />
      )}
      {del && (
        <Modal title="Delete your account?" onClose={() => setDel(false)}>
          <p>
            This removes your profile, notes, flashcards, bookmarks, chats and offline packs from
            this browser. It cannot be undone.
          </p>
          <button className="ink-button" disabled={busy} onClick={deleteAccount}>
            {busy ? "Deleting…" : "Yes, delete everything"}
          </button>
        </Modal>
      )}
    </div>
  );
}
