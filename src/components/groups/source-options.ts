// Labels for sources that members can attach in group threads (display only).
const LABELS: Record<string, string> = {
  art50: "Art. 50(1)", "art50-2": "Art. 50(2)", cap23: "Cap. 23 s.2(1)", "currie-misa": "Currie v Misa",
  roscorla: "Roscorla v Thomas", carlill: "Carlill, 1893", dunlop: "Dunlop v Selfridge", giella: "Giella, 1973",
  mrao: "Mrao, 2003", muruatetu: "Muruatetu, 2017", donoghue: "Donoghue, 1932", caparo: "Caparo, 1990",
  "evidence-s107": "Evidence Act s.107", pipeplastic: "Pipeplastic, 2001",
};
export const sourceLookup = (id: string) => LABELS[id] ?? id;
