import { createFileRoute } from "@tanstack/react-router";
import { TutorHome } from "@/components/tutor";
import { modes, pageHead } from "@/lib/onus";
import type { TutorMode } from "@/types/api";

const VALID_MODES = new Set<TutorMode>(modes.map((m) => m.id));

export const Route = createFileRoute("/app/")({
  validateSearch: (s: Record<string, unknown>) => ({
    q: typeof s["q"] === "string" ? s["q"] : "",
    ...(typeof s["unit"] === "string" && s["unit"] ? { unit: s["unit"] } : {}),
    ...(typeof s["mode"] === "string" && VALID_MODES.has(s["mode"] as TutorMode)
      ? { mode: s["mode"] as TutorMode }
      : {}),
  }),
  head: () => pageHead("Tutor Workspace"),
  component: Home,
});
function Home() {
  const { q, unit, mode } = Route.useSearch();
  return <TutorHome prefill={q} initialUnit={unit} initialMode={mode} />;
}
