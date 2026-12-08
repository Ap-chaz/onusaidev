import { createFileRoute, Link } from "@tanstack/react-router";
import { Suspense } from "react";
import { GraduationCap } from "lucide-react";
import { pageHead } from "@/lib/onus";
import { Loading } from "@/components/common";
import { useAuth } from "@/components/auth";
import { usePrefs } from "@/components/prefs";
import { PageHead, Tabs } from "@/components/layout/tabs";
import { Assignments, Endorsements, Insights } from "@/components/lecturer/portal";

type Tab = "assignments" | "insights" | "review";
export const Route = createFileRoute("/app/lecturer")({
  validateSearch: (s: Record<string, unknown>) => ({
    tab: (["assignments", "insights", "review"].includes(String(s["tab"])) ? String(s["tab"]) : "assignments") as Tab,
  }),
  head: () => pageHead("Lecturer Portal"),
  component: Lecturer,
});
function Lecturer() {
  const { user } = useAuth();
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { t } = usePrefs();
  if (user?.role === "student")
    return (
      <div className="empty-state"><GraduationCap size={30} /><h1>Lecturer access only</h1><p>Use the role switcher in the profile menu to explore this portal.</p><Link to="/app" search={{ q: "" }} className="ghost">Return to Tutor</Link></div>
    );
  return (
    <div className="page-content wide">
      <PageHead eyebrow="TEACH WITH THE SOURCE" title={t("lecturer.heading")} desc="Assign readings, see where your cohort struggles, and endorse briefs." right={<span className="neutral-badge">{user?.role === "admin" ? "Administrator" : "Lecturer"}</span>} />
      <Tabs<Tab> label="Lecturer sections" active={tab} onChange={(next) => navigate({ search: { tab: next } })} tabs={[{ id: "assignments", label: "Assigned Readings" }, { id: "insights", label: "Cohort Struggle Insights" }, { id: "review", label: "Endorsement & Review" }]} />
      <div className="tab-body">
        <Suspense fallback={<Loading />}>
          {tab === "assignments" && <Assignments />}
          {tab === "insights" && <Insights />}
          {tab === "review" && <Endorsements />}
        </Suspense>
      </div>
    </div>
  );
}
