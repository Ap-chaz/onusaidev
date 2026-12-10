import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/onus";
import { usePrefs } from "@/components/prefs";
import { PageHead } from "@/components/layout/tabs";
import { STUDY_API_LIVE } from "@/services/api";
import { SavedLibrary } from "@/components/revision/saved-library";

export const Route = createFileRoute("/app/saved")({
  head: () => pageHead("Saved Library"),
  component: Saved,
});
function Saved() {
  const { t } = usePrefs();
  return (
    <div className="page-content">
      <PageHead eyebrow="YOUR OWN SHELF" title={t("saved.heading")} desc={STUDY_API_LIVE ? "Notes, bookmarks and saved resources synced to your account." : "Notes, bookmarks and offline packs stored in this browser."} />
      <SavedLibrary />
    </div>
  );
}
