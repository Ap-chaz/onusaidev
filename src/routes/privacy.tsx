import { createFileRoute } from "@tanstack/react-router";
import { LegalNotice } from "@/components/legal-notice";
import { pageHead } from "@/lib/onus";
export const Route = createFileRoute("/privacy")({
  head: () => pageHead("Privacy"),
  component: () => <LegalNotice privacy={true} />,
});
