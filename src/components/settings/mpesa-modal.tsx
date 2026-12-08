import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { api } from "@/services/api";
import type { MpesaCheckoutRequest, MpesaPaymentStatus } from "@/types/api";
import { Modal } from "../common";

const PLANS = [
  { id: "exam_crunch", label: "Exam Crunch Pass — KES 150 / week" },
  { id: "semester_scholar", label: "Semester Scholar — KES 450 / month" },
] as const;
export function MpesaModal({ initial, onClose, onPaid }: { initial: MpesaCheckoutRequest["plan"]; onClose: () => void; onPaid: () => void }) {
  const [plan, setPlan] = useState<MpesaCheckoutRequest["plan"]>(initial);
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<MpesaPaymentStatus | null>(null);
  const start = useMutation({ mutationFn: api.initiateStk, onSuccess: setStatus });
  useEffect(() => {
    if (!status || status.state !== "pending") return;
    const timer = setTimeout(async () => {
      try {
        const next = await api.getStkStatus(status.checkoutId);
        setStatus(next);
        if (next.state === "confirmed") onPaid();
      } catch {
        setStatus({ ...status, state: "failed", message: "We could not check the payment. Please try again." });
      }
    }, 1400);
    return () => clearTimeout(timer);
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal title="M-Pesa checkout" onClose={onClose}>
      {!status || status.state === "failed" ? (
        <form onSubmit={(e) => { e.preventDefault(); start.mutate({ phone, plan }); }}>
          <label>Plan<select value={plan} onChange={(e) => setPlan(e.target.value as MpesaCheckoutRequest["plan"])}>{PLANS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          <label>Safaricom number<input inputMode="tel" autoComplete="tel" placeholder="+254 7XX XXX XXX" value={phone} onChange={(e) => setPhone(e.target.value)} required /></label>
          {status?.state === "failed" && <p role="alert" className="form-error">{status.message}</p>}
          {start.isError && <p role="alert" className="form-error">{start.error.message}</p>}
          <button className="ink-button" disabled={start.isPending}>{start.isPending ? "Sending…" : "Send STK push"}</button>
          <p className="micro">Demo only: no money moves and no real M-Pesa request is sent.</p>
        </form>
      ) : status.state === "pending" ? (
        <div className="stk-state" role="status"><Loader2 className="spin" size={28} /><h3>{status.message}</h3><p className="muted">KES {status.amountKes} to Onus AI (demo)</p></div>
      ) : (
        <div className="stk-state" role="status"><CheckCircle2 size={30} /><h3>{status.message}</h3><p className="mono">{status.receipt}</p><p className="muted">KES {status.amountKes} · plan activated</p><button className="ghost" onClick={onClose}>Done</button></div>
      )}
    </Modal>
  );
}
