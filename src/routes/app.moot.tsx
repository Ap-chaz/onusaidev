import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/onus";
import { PageHead } from "@/components/layout/tabs";
import { MootCourt } from "@/components/moot/moot-court";

export const Route = createFileRoute("/app/moot")({
  head: () => pageHead("Moot Court"),
  component: Moot,
});
function Moot() {
  return (
    <div className="page-content wide">
      <PageHead eyebrow="ARGUE THE POINT" title="Moot Court" desc="Take a side, make your submissions, answer the bench. Practice problems are drawn from the Kenyan legal corpus." />
      <MootCourt />
    </div>
  );
}
