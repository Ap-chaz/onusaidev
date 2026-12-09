import type { AuditEntry } from "@/types/api";
import { load, save } from "./store";

const seed = (): AuditEntry[] => {
  const t = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  return [
    { id: "a1", at: t(26), actor: "Amani Mwangi", action: "document.recheck", target: "Constitution of Kenya 2010, Art. 50", detail: "Re-checked against Kenya Law, no change." },
    { id: "a2", at: t(50), actor: "Amani Mwangi", action: "user.role", target: "Dr. Peter Mwangi", detail: "Role set to lecturer." },
    { id: "a3", at: t(75), actor: "Amani Mwangi", action: "eval.run", target: "Evaluation suite", detail: "Pass rate 88.9%." },
  ];
};
export const getAuditLog = (): AuditEntry[] => load<AuditEntry[]>("audit", seed());
export function logAudit(actor: string, action: string, target: string, detail: string): void {
  const entry: AuditEntry = { id: crypto.randomUUID(), at: new Date().toISOString(), actor, action, target, detail };
  save("audit", [entry, ...getAuditLog()].slice(0, 300));
}
