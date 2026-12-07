import { createFileRoute } from "@tanstack/react-router";
import { AuthScreen } from "@/components/auth";
import { pageHead } from "@/lib/onus";
export const Route = createFileRoute("/login")({
  head: () => pageHead("Login"),
  component: () => <AuthScreen kind="login" />,
});
