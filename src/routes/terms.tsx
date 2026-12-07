import { createFileRoute } from "@tanstack/react-router";
import { LegalNotice } from "@/components/legal-notice";
import { pageHead } from "@/lib/onus";
export const Route = createFileRoute("/terms")({
  head: () => pageHead("Terms"),
  component: () => <LegalNotice privacy={false} />,
});
