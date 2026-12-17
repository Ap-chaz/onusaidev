import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";
import { savedQuery } from "@/lib/onus";

// Labels for sources that members can attach in group threads (display only).
const LABELS: Record<string, string> = {
  art50: "Art. 50(1)", "art50-2": "Art. 50(2)", cap23: "Cap. 23 s.2(1)", "currie-misa": "Currie v Misa",
  roscorla: "Roscorla v Thomas", carlill: "Carlill, 1893", dunlop: "Dunlop v Selfridge", giella: "Giella, 1973",
  mrao: "Mrao, 2003", muruatetu: "Muruatetu, 2017", donoghue: "Donoghue, 1932", caparo: "Caparo, 1990",
  "evidence-s107": "Evidence Act s.107", pipeplastic: "Pipeplastic, 2001",
};
export const sourceLookup = (id: string) => LABELS[id] ?? id;

export interface GroupPickerOption {
  id: string;
  label: string;
}

/** Dropdown options for group forms, filled from the units, briefs and saved sources in the app. */
export function useGroupPickers() {
  const unitsQuery = useQuery({ queryKey: ["units"], queryFn: api.getUnits, staleTime: 5 * 60_000 });
  const briefsQuery = useQuery({ queryKey: ["briefs"], queryFn: api.getBriefs, staleTime: Infinity });
  const saved = useQuery(savedQuery);
  const briefs: GroupPickerOption[] = (briefsQuery.data ?? []).map((b) => ({
    id: b.id,
    label: `${b.caseName}, ${b.year}`,
  }));
  const sourceLabels = new Map<string, string>();
  for (const b of briefsQuery.data ?? []) {
    sourceLabels.set(b.id, `${b.caseName}, ${b.year}`);
  }
  for (const s of [...(saved.data?.offlineItems ?? []), ...(saved.data?.bookmarks ?? [])]) {
    if (!sourceLabels.has(s.id)) sourceLabels.set(s.id, s.shortLabel ?? s.title);
  }
  const sources: GroupPickerOption[] = [...sourceLabels].map(([id, label]) => ({ id, label }));
  const units: GroupPickerOption[] = (unitsQuery.data ?? []).map((u) => ({ id: u.id, label: u.name }));
  const unitLabels = new Map(units.map((u) => [u.id, u.label]));
  return {
    units,
    briefs,
    sources,
    labelFor: (id: string) => sourceLabels.get(id) ?? sourceLookup(id),
    unitName: (id: string) => unitLabels.get(id) ?? id.toUpperCase(),
    loading: unitsQuery.isLoading || briefsQuery.isLoading,
  };
}
