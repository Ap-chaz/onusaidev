import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Clock } from "lucide-react";
import { api } from "@/services/api";
import type { BillingCycle, MpesaCheckoutRequest, MpesaPaymentStatus } from "@/types/api";
import { useAuth } from "../auth";
import { Modal } from "../common";

const PLANS: {
  id: MpesaCheckoutRequest["plan"];
  monthlyLabel: string;
  examSeasonLabel: string;
}[] = [
  {
    id: "topup_15",
    monthlyLabel: "KES 50 Quick Top-Up — +15 bonus credits (never expires)",
    examSeasonLabel: "KES 50 Quick Top-Up — +15 bonus credits (never expires)",
  },
  {
    id: "exam_pass",
    monthlyLabel: "7-Day Exam Pass — KES 150 (25 credits/day)",
    examSeasonLabel: "7-Day Exam Pass — KES 150 (25 credits/day)",
  },
  {
    id: "semester_pass",
    monthlyLabel: "120-Day Semester Pass — KES 750 (25 credits/day)",
    examSeasonLabel: "120-Day Semester Pass — KES 750 (25 credits/day)",
  },
  {
    id: "annual_pro",
    monthlyLabel: "KSL & Annual Pro — KES 2,800 (40 credits/day)",
    examSeasonLabel: "KSL & Annual Pro — KES 2,800 (40 credits/day)",
  },
];

export function MpesaModal({
  initial,
  billingCycle = "monthly",
  onClose,
  onPaid,
}: {
  initial: MpesaCheckoutRequest["plan"];
  billingCycle?: BillingCycle;
  onClose: () => void;
  onPaid: () => void;
}) {
  const { user } = useAuth();
  const [plan, setPlan] = useState<MpesaCheckoutRequest["plan"]>(initial);
  const [phone, setPhone] = useState(user?.phoneNumber ?? "");
  const [status, setStatus] = useState<MpesaPaymentStatus | null>(null);
  const start = useMutation({
    mutationFn: api.initiateStk,
    onSuccess: (res) => {
      setStatus(res);
      if (res.state === "confirmed") onPaid();
    },
  });
  const refreshStatus = useMutation({
    mutationFn: api.getStkStatus,
    onSuccess: (res) => {
      setStatus(res);
      if (res.state === "confirmed") onPaid();
    },
  });

  return (
    <Modal title="M-Pesa checkout" onClose={onClose}>
      {!status || status.state === "failed" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            start.mutate({ phone, plan, billingCycle });
          }}
        >
          <label>
            Plan
            <select
              value={plan}
              onChange={(e) => setPlan(e.target.value as MpesaCheckoutRequest["plan"])}
            >
              {PLANS.map((p) => (
                <option key={p.id} value={p.id}>
                  {billingCycle === "exam_season" ? p.examSeasonLabel : p.monthlyLabel}
                </option>
              ))}
            </select>
          </label>
          <label>
            Safaricom number
            <input
              inputMode="tel"
              autoComplete="tel"
              placeholder="07XX XXX XXX or +254 7XX XXX XXX"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </label>
          {status?.state === "failed" && (
            <p role="alert" className="form-error">
              {status.message}
            </p>
          )}
          {start.isError && (
            <p role="alert" className="form-error">
              {start.error.message}
            </p>
          )}
          <button className="ink-button" disabled={start.isPending}>
            {start.isPending ? "Sending…" : "Send STK push"}
          </button>
          <p className="micro">
            Safaricom Daraja credentials are required to process live M-Pesa charges.
          </p>
        </form>
      ) : status.state === "pending" ? (
        <div className="stk-state" role="status">
          <Clock size={28} />
          <h3>Checkout recorded (pending)</h3>
          <p className="muted">
            KES {status.amountKes} · {status.message}
          </p>
          <div className="answer-actions">
            <button
              type="button"
              className="ghost"
              disabled={refreshStatus.isPending}
              onClick={() => refreshStatus.mutate(status.checkoutId)}
            >
              {refreshStatus.isPending ? "Checking…" : "Check status"}
            </button>
            <button type="button" className="ink-button" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="stk-state" role="status">
          <CheckCircle2 size={30} />
          <h3>{status.message}</h3>
          {status.receipt && <p className="mono">{status.receipt}</p>}
          <p className="muted">KES {status.amountKes} · plan activated</p>
          <button className="ghost" onClick={onClose}>
            Done
          </button>
        </div>
      )}
    </Modal>
  );
}
