import { useEffect, useRef, useState } from "react";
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
    monthlyLabel: "KES 49 Quick Top-Up — +15 bonus credits (never expires)",
    examSeasonLabel: "KES 49 Quick Top-Up — +15 bonus credits (never expires)",
  },
  {
    id: "exam_pass",
    monthlyLabel: "7-Day Exam Pass — KES 149 (25 credits/day)",
    examSeasonLabel: "7-Day Exam Pass — KES 149 (25 credits/day)",
  },
  {
    id: "semester_pass",
    monthlyLabel: "120-Day Semester Pass — KES 749 (25 credits/day)",
    examSeasonLabel: "120-Day Semester Pass — KES 749 (25 credits/day)",
  },
  {
    id: "annual_pro",
    monthlyLabel: "KSL & Annual Pro — KES 2,799 (40 credits/day)",
    examSeasonLabel: "KSL & Annual Pro — KES 2,799 (40 credits/day)",
  },
];

const POLL_EVERY_MS = 4_000;
const POLL_FOR_MS = 5 * 60_000;
const isPaid = (s: MpesaPaymentStatus) => s.state === "completed" || s.state === "confirmed";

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
  const paidRef = useRef<string | null>(null);
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;
  function applyStatus(res: MpesaPaymentStatus) {
    setStatus(res);
    if (isPaid(res) && paidRef.current !== res.checkoutId) {
      paidRef.current = res.checkoutId;
      onPaidRef.current();
    }
  }
  const start = useMutation({ mutationFn: api.initiateStk, onSuccess: applyStatus });
  const refreshStatus = useMutation({ mutationFn: api.getStkStatus, onSuccess: applyStatus });

  // While the customer enters their PIN, keep checking so the plan unlocks without a click.
  const pendingId = status?.state === "pending" ? status.checkoutId : null;
  useEffect(() => {
    if (!pendingId) return;
    const startedAt = Date.now();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      const res = await api.getStkStatus(pendingId).catch(() => null);
      if (stopped) return;
      if (res && res.state !== "pending") applyStatus(res);
      else if (Date.now() - startedAt < POLL_FOR_MS) timer = setTimeout(check, POLL_EVERY_MS);
    };
    timer = setTimeout(check, POLL_EVERY_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [pendingId]);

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
