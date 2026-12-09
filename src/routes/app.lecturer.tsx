import { createFileRoute, Link } from "@tanstack/react-router";
import { Suspense } from "react";
import { GraduationCap } from "lucide-react";
import { pageHead } from "@/lib/onus";
import { Loading } from "@/components/common";
import { useAuth } from "@/components/auth";
import { usePrefs } from "@/components/prefs";
import { PageHead, Tabs } from "@/components/layout/tabs";
import { Overview } from "@/components/lecturer/overview";
import { Classes } from "@/components/lecturer/classes";
import { Assignments } from "@/components/lecturer/assignments";
import { Exams } from "@/components/lecturer/exams";
import { Marking } from "@/components/lecturer/marking";
import { ClassInsightsView } from "@/components/lecturer/insights";
import { ContentReview, FlaggedAnswers } from "@/components/lecturer/review";
import { Announcements, LecturerSettingsPanel } from "@/components/lecturer/comms";

const TABS = ["overview", "classes", "assignments", "exams", "marking", "insights", "review", "flags", "announcements", "settings"] as const;
type Tab = (typeof TABS)[number];
export const Route = createFileRoute("/app/lecturer")({
  validateSearch: (s: Record<string, unknown>) => ({
    tab: ((TABS as readonly string[]).includes(String(s["tab"])) ? String(s["tab"]) : "overview") as Tab,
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
      <PageHead eyebrow="TEACH WITH THE SOURCE" title={t("lecturer.heading")} desc="Run your classes, set work, mark answers and see where your cohort struggles." right={<span className="neutral-badge">{user?.role === "admin" ? "Administrator" : "Lecturer"}</span>} />
      <Tabs<Tab> label="Lecturer sections" active={tab} onChange={(next) => navigate({ search: { tab: next } })} tabs={[{ id: "overview", label: t("lec.tab.overview") }, { id: "classes", label: t("lec.tab.classes") }, { id: "assignments", label: t("lec.tab.assignments") }, { id: "exams", label: t("lec.tab.exams") }, { id: "marking", label: t("lec.tab.marking") }, { id: "insights", label: t("lec.tab.insights") }, { id: "review", label: t("lec.tab.review") }, { id: "flags", label: t("lec.tab.flags") }, { id: "announcements", label: t("lec.tab.announcements") }, { id: "settings", label: t("lec.tab.settings") }]} />
      <div className="tab-body">
        <Suspense fallback={<Loading />}>
          {tab === "overview" && <Overview />}
          {tab === "classes" && <Classes />}
          {tab === "assignments" && <Assignments />}
          {tab === "exams" && <Exams />}
          {tab === "marking" && <Marking />}
          {tab === "insights" && <ClassInsightsView />}
          {tab === "review" && <ContentReview />}
          {tab === "flags" && <FlaggedAnswers />}
          {tab === "announcements" && <Announcements />}
          {tab === "settings" && <LecturerSettingsPanel />}
        </Suspense>
      </div>
    </div>
  );
}
