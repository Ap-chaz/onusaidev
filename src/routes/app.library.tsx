import { createFileRoute, Outlet, useHydrated } from "@tanstack/react-router";
import { Loading } from "@/components/common";

export const Route = createFileRoute("/app/library")({
  component: LibraryLayout,
});

/**
 * The library reads need the session cookie, and the server render has none. Rendering the
 * screens only after hydration keeps the first fetch in the browser, where the cookie is sent.
 */
function LibraryLayout() {
  const hydrated = useHydrated();
  if (!hydrated) return <Loading label="Opening the Academic Library…" />;
  return <Outlet />;
}
