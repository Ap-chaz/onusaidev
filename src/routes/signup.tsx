import { createFileRoute } from "@tanstack/react-router";
import { AuthScreen } from "@/components/auth";
import { pageHead } from "@/lib/onus";
export const Route = createFileRoute("/signup")({
  head: () => pageHead("Signup"),
  component: () => <AuthScreen kind="signup" />,
});
