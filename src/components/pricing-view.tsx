import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Sparkles } from "lucide-react";
import { getEffectiveCreditTotals } from "@/lib/credits";
import { api } from "@/services/api";
import type { BillingCycle, MpesaCheckoutRequest } from "@/types/api";
import { useAuth } from "@/components/auth";
import { usePrefs } from "@/components/prefs";
import { PageHead } from "@/components/layout/tabs";
import { MpesaModal } from "@/components/settings/mpesa-modal";

const COPY = {
  en: {
    eyebrow: "PLANS & PRICING",
    title: "Choose your study plan",
    desc: "Start free with grounded Kenyan law answers, or upgrade via M-Pesa for exam season.",
    monthly: "Monthly / Weekly",
    examSeason: "Exam Season",
    current: "Current plan",
    upgrade: "Upgrade via M-Pesa",
    signInToUpgrade: "Log in to upgrade",
    freeBtn: "Included",
    cancel: "Cancel active plan",
    cancelConfirm:
      "Cancel your plan now? You lose paid access immediately, including any days left. Top-up credits stay.",
    quotaLabel: (rem: number | null, lim: number | null, bonus = 0) => {
      if (lim === null) return "Unlimited study credits";
      const totals = getEffectiveCreditTotals(rem ?? lim, lim, bonus);
      return `${totals.remaining} of ${totals.limit} study credits left today`;
    },
    compareTitle: "What each tier includes",
    paymentsTitle: "Payment history",
    noPayments: "No M-Pesa checkout transactions yet.",
    rows: [
      ["Daily Study Credits (resets 00:00 EAT)", "4", "25", "25", "40"],
      ["Cached case briefs & flashcards", "Unlimited", "Unlimited", "Unlimited", "Unlimited"],
      ["IRAC practice & Solo Moot Court", "Starter", "Full", "Full", "Full + Priority Critic"],
      ["Turn into Notes + PDF export", "—", "Included", "Included", "Included"],
      ["Onus Connect Pro & offline packs", "—", "—", "Included", "Included"],
    ],
  },
  sw: {
    eyebrow: "MIPANGO NA BEI",
    title: "Chagua mpango wako wa masomo",
    desc: "Anza bure na majibu yaliyothibitishwa ya sheria ya Kenya, au panda daraja kwa M-Pesa.",
    monthly: "Kwa Mwezi / Wiki",
    examSeason: "Msimu wa Mitihani",
    current: "Mpango wa sasa",
    upgrade: "Lipia kwa M-Pesa",
    signInToUpgrade: "Ingia ili kulipia",
    freeBtn: "Imejumuishwa",
    cancel: "Sitisha mpango wa sasa",
    cancelConfirm:
      "Sitisha mpango wako sasa? Utapoteza huduma za kulipia mara moja, pamoja na siku zilizobaki. Mikopo ya nyongeza itabaki.",
    quotaLabel: (rem: number | null, lim: number | null, bonus = 0) => {
      if (lim === null) return "Mikopo isiyo na kikomo";
      const totals = getEffectiveCreditTotals(rem ?? lim, lim, bonus);
      return `Mikopo ${totals.remaining} kati ya ${totals.limit} imebaki leo`;
    },
    compareTitle: "Kinachojumuishwa katika kila mpango",
    paymentsTitle: "Historia ya malipo",
    noPayments: "Hakuna miamala ya M-Pesa bado.",
    rows: [
      ["Mikopo ya Masomo kwa siku", "4", "25", "25", "40"],
      ["Muhtasari wa kesi na kadi", "Bila kikomo", "Bila kikomo", "Bila kikomo", "Bila kikomo"],
      ["Mazoezi ya IRAC na Moot Court", "Msingi", "Kamili", "Kamili", "Kamili + Uhakiki"],
      ["Hifadhi maelezo na pakua PDF", "—", "Imejumuishwa", "Imejumuishwa", "Imejumuishwa"],
      ["Onus Connect Pro na vifurushi", "—", "—", "Imejumuishwa", "Imejumuishwa"],
    ],
  },
} as const;

export function PricingView() {
  const { user, setUser } = useAuth();
  const { lang } = usePrefs();
  const navigate = useNavigate();
  const c = COPY[lang];
  const client = useQueryClient();
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [payPlan, setPayPlan] = useState<MpesaCheckoutRequest["plan"] | null>(null);

  const plans = useQuery({ queryKey: ["billing-plans"], queryFn: api.getPricingPlans });
  const sub = useQuery({
    queryKey: ["billing-subscription"],
    queryFn: api.getSubscription,
    enabled: Boolean(user),
  });
  const cancel = useMutation({
    mutationFn: api.cancelSubscription,
    onSuccess: async () => {
      const [updated] = await Promise.all([
        api.me(),
        client.invalidateQueries({ queryKey: ["billing-subscription"] }),
      ]);
      if (updated) setUser(updated);
    },
  });

  const activeTier = user ? (sub.data?.tier ?? user.subscriptionTier ?? "free") : null;

  return (
    <div className="page-content wide">
      <PageHead eyebrow={c.eyebrow} title={c.title} desc={c.desc} />

      {sub.data && (
        <div className="pricing-toolbar">
          <p className="micro">
            <Sparkles size={13} aria-hidden="true" />{" "}
            {c.quotaLabel(sub.data.remainingToday, sub.data.dailyLimit, sub.data.bonusCredits ?? 0)}
            {sub.data.expiresAt ? ` · Expires ${sub.data.expiresAt.slice(0, 10)}` : ""}
          </p>
        </div>
      )}

      {plans.isLoading && <p className="micro">Loading plans…</p>}
      {plans.isError && (
        <p role="alert" className="form-error">
          {plans.error.message}
        </p>
      )}

      <div className="pricing-grid">
        {(plans.data ?? []).map((p) => {
          const isCurrent = activeTier === p.id;
          const kes = cycle === "exam_season" ? p.examSeasonKes : p.monthlyKes;
          const unitLabel =
            kes === 0
              ? ""
              : p.id === "topup_15"
                ? lang === "sw"
                  ? " / mara moja (+15)"
                  : " / one-time (+15 credits)"
                : p.id === "exam_pass" || p.id === "exam_crunch"
                  ? lang === "sw"
                    ? " / siku 7"
                    : " / 7 days"
                  : p.id === "semester_pass" || p.id === "semester_scholar"
                    ? lang === "sw"
                      ? " / siku 120"
                      : " / 120 days"
                    : lang === "sw"
                      ? " / siku 365"
                      : " / 365 days";
          return (
            <article key={p.id} className={`pricing-card ${isCurrent ? "current" : ""}`}>
              <div className="pricing-card-head">
                <span className="neutral-badge">{p.badge[lang]}</span>
                {isCurrent && <span className="review-badge">{c.current}</span>}
              </div>
              <h2>{p.name[lang]}</h2>
              <p className="pricing-price">
                <strong>KES {kes}</strong>
                {unitLabel && <span>{unitLabel}</span>}
              </p>
              <p className="muted">{p.blurb[lang]}</p>
              <ul className="pricing-features">
                {p.features[lang].map((f) => (
                  <li key={f}>
                    <Check size={14} aria-hidden="true" /> {f}
                  </li>
                ))}
              </ul>
              {p.id === "free" ? (
                <button type="button" className="ghost" disabled>
                  {isCurrent ? c.current : c.freeBtn}
                </button>
              ) : !user ? (
                <button
                  type="button"
                  className="ink-button"
                  onClick={() => navigate({ to: "/login" })}
                >
                  {c.signInToUpgrade}
                </button>
              ) : (
                <button
                  type="button"
                  className={isCurrent ? "ghost" : "ink-button"}
                  onClick={() => setPayPlan(p.id as MpesaCheckoutRequest["plan"])}
                >
                  {isCurrent ? c.current : c.upgrade}
                </button>
              )}
            </article>
          );
        })}
      </div>

      {user && activeTier && activeTier !== "free" && activeTier !== "institutional" && (
        <div className="pricing-cancel-row">
          <button
            type="button"
            className="ghost danger"
            disabled={cancel.isPending}
            onClick={() => {
              if (window.confirm(c.cancelConfirm)) cancel.mutate();
            }}
          >
            {cancel.isPending ? "Cancelling…" : c.cancel}
          </button>
          {cancel.isError && (
            <p role="alert" className="form-error">
              {cancel.error.message}
            </p>
          )}
        </div>
      )}

      <section className="settings-card">
        <h2>{c.compareTitle}</h2>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Feature</th>
                <th>Free Starter (KES 0)</th>
                <th>7-Day Exam Pass (KES 149)</th>
                <th>120-Day Semester Pass (KES 749)</th>
                <th>Annual / KSL Pro (KES 2,799)</th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map(([feat, freeVal, examVal, semVal, proVal]) => (
                <tr key={feat}>
                  <td>{feat}</td>
                  <td>{freeVal}</td>
                  <td>{examVal}</td>
                  <td>{semVal}</td>
                  <td>{proVal}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {user && (
        <section className="settings-card">
          <h2>{c.paymentsTitle}</h2>
          {!sub.data?.payments.length ? (
            <p className="muted">{c.noPayments}</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Plan</th>
                    <th>Amount</th>
                    <th>Phone</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sub.data.payments.map((tx) => (
                    <tr key={tx.checkoutId}>
                      <td>{tx.createdAt.slice(0, 10)}</td>
                      <td>{tx.planId}</td>
                      <td className="mono">KES {tx.amountKes}</td>
                      <td className="mono">{tx.phoneMasked}</td>
                      <td>
                        <span className="neutral-badge">{tx.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {payPlan && (
        <MpesaModal
          initial={payPlan}
          billingCycle={cycle}
          onClose={() => setPayPlan(null)}
          onPaid={async () => {
            const [updated] = await Promise.all([
              api.me(),
              client.invalidateQueries({ queryKey: ["billing-subscription"] }),
            ]);
            if (updated) setUser(updated);
          }}
        />
      )}
    </div>
  );
}
