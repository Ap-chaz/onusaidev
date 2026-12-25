import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/onus";
import { VaultHome, type LibrarySearch } from "@/components/library/student/vault-home";

export const Route = createFileRoute("/app/library/")({
  validateSearch: (search: Record<string, unknown>): LibrarySearch => ({
    tab:
      search["tab"] === "saved"
        ? "saved"
        : search["tab"] === "uploads"
          ? "uploads"
          : "browse",
    unit: typeof search["unit"] === "string" ? search["unit"] : "",
    q: typeof search["q"] === "string" ? search["q"] : "",
  }),
  head: () => pageHead("Academic Library"),
  component: LibraryIndex,
});

function LibraryIndex() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <VaultHome
      search={search}
      onSearch={(patch) => navigate({ search: (prev) => ({ ...prev, ...patch }), resetScroll: false })}
    />
  );
}
