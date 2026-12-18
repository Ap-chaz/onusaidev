import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/onus";
import {
  CONNECT_TABS,
  ConnectWorkspace,
  type ConnectTab,
} from "@/components/connect/connect-workspace";

export const Route = createFileRoute("/app/connect")({
  validateSearch: (s: Record<string, unknown>): { tab: ConnectTab } => ({
    tab: (CONNECT_TABS as readonly string[]).includes(String(s["tab"]))
      ? (String(s["tab"]) as ConnectTab)
      : "rooms",
  }),
  head: () => pageHead("Onus Connect"),
  component: ConnectPage,
});

function ConnectPage() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();

  return <ConnectWorkspace tab={tab} onTabChange={(next) => navigate({ search: { tab: next } })} />;
}
