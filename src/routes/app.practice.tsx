import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/onus";
import { usePrefs } from "@/components/prefs";
import { PageHead, Tabs } from "@/components/layout/tabs";
import { IracMarker } from "@/components/practice/irac-marker";
import { Quizzes } from "@/components/practice/quizzes";
import { PastPapers } from "@/components/practice/past-papers";

type Tab = "irac" | "quizzes" | "papers";
const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
export const Route = createFileRoute("/app/practice")({
  validateSearch: (s: Record<string, unknown>) => ({
    tab: (["irac", "quizzes", "papers"].includes(str(s["tab"], "")) ? str(s["tab"], "irac") : "irac") as Tab,
    unit: str(s["unit"], "all"),
    paper: str(s["paper"], ""),
  }),
  head: () => pageHead("Practice & IRAC"),
  component: Practice,
});
function Practice() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { t } = usePrefs();
  const set = (patch: Partial<typeof search>) =>
    navigate({ search: (p) => ({ ...p, ...patch }), resetScroll: false });
  return (
    <div className="page-content wide">
      <PageHead eyebrow="PRACTISE LIKE THE EXAM" title={t("practice.heading")} desc="Mark your IRAC answers, test yourself by unit, and work through past-paper style questions." />
      <Tabs<Tab> label="Practice sections" active={search.tab} onChange={(tab) => set({ tab })} tabs={[{ id: "irac", label: "IRAC “Mark My Answer”" }, { id: "quizzes", label: "Topic Quizzes" }, { id: "papers", label: "Past-Paper Bank" }]} />
      <div className="tab-body">
        {search.tab === "irac" && <IracMarker paperId={search.paper} onPaper={(paper) => set({ paper })} />}
        {search.tab === "quizzes" && <Quizzes unit={search.unit} onUnit={(unit) => set({ unit })} />}
        {search.tab === "papers" && <PastPapers onAttempt={(paper) => set({ tab: "irac", paper })} />}
      </div>
    </div>
  );
}
