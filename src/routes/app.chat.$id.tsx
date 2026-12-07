import { createFileRoute } from "@tanstack/react-router";
import { Conversation } from "@/components/tutor";
import { pageHead } from "@/lib/onus";
export const Route = createFileRoute("/app/chat/$id")({
  head: () => pageHead("Study Conversation"),
  component: Chat,
});
function Chat() {
  const { id } = Route.useParams();
  return <Conversation id={id} />;
}
