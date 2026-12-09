import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/onus";
import { DocumentPreview } from "@/components/library/student/document-preview";

export const Route = createFileRoute("/app/library/material/$materialId")({
  head: () => pageHead("Library document"),
  component: MaterialPage,
});

function MaterialPage() {
  const { materialId } = Route.useParams();
  return <DocumentPreview materialId={materialId} />;
}
