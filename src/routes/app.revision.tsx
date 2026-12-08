import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/onus";
import { usePrefs } from "@/components/prefs";
import { PageHead, Tabs } from "@/components/layout/tabs";
import { Flashcards } from "@/components/revision/flashcards";
import { Progress } from "@/components/revision/progress";
import { SavedLibrary } from "@/components/revision/saved-library";

type Tab = "cards" | "progress" | "notes";
export const Route = createFileRoute("/app/revision")({
  validateSearch: (s: Record<string, unknown>) => ({
    tab: (["cards", "progress", "notes"].includes(String(s["tab"])) ? String(s["tab"]) : "cards") as Tab,
  }),
  head: () => pageHead("Revision & Progress"),
  component: Revision,
});
function Revision() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { t } = usePrefs();
  return (
    <div className="page-content">
      <PageHead eyebrow="REMEMBER WHAT YOU READ" title={t("revision.heading")} desc="Spaced repetition, a calm dashboard and your own notes." />
      <Tabs<Tab> label="Revision sections" active={tab} onChange={(next) => navigate({ search: { tab: next } })} tabs={[{ id: "cards", label: "Flashcards" }, { id: "progress", label: "Progress" }, { id: "notes", label: "Notes & Bookmarks" }]} />
      <div className="tab-body">
        {tab === "cards" && <Flashcards />}
        {tab === "progress" && <Progress />}
        {tab === "notes" && <SavedLibrary />}
      </div>
    </div>
  );
}
