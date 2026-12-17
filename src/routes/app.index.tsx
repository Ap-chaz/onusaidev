import { createFileRoute } from "@tanstack/react-router";
import { TutorHome } from "@/components/tutor";
import { pageHead } from "@/lib/onus";
export const Route = createFileRoute("/app/")({
  validateSearch: (s: Record<string, unknown>) => ({
    q: typeof s["q"] === "string" ? s["q"] : "",
    ...(typeof s["unit"] === "string" && s["unit"] ? { unit: s["unit"] } : {}),
  }),
  head: () => pageHead("Tutor Workspace"),
  component: Home,
});
function Home() {
  const { q, unit } = Route.useSearch();
  return <TutorHome prefill={q} initialUnit={unit} />;
}
