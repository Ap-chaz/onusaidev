import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/app/library")({
  component: LibraryLayout,
});

function LibraryLayout() {
  return <Outlet />;
}
