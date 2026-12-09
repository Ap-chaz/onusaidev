import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";
import type { LecturerClass } from "@/types/api";

export const when = (iso: string) => new Date(iso).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" });
export const whenTime = (iso: string) => new Date(iso).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** `datetime-local` value from an ISO string (local time). */
export const toLocalInput = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : "");
export const useClasses = () => useQuery({ queryKey: ["lec-classes"], queryFn: api.getClasses });
export function ClassSelect({ classes, value, onChange, all = false, label = "Class" }: { classes: LecturerClass[]; value: string; onChange: (v: string) => void; all?: boolean; label?: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {all && <option value="all">All classes</option>}
      {classes.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}
export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="empty-state compact"><h2>{title}</h2>{children && <p>{children}</p>}</div>;
}
