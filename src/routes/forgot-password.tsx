import { createFileRoute } from "@tanstack/react-router";
import { AuthScreen } from "@/components/auth";
import { pageHead } from "@/lib/onus";
export const Route = createFileRoute("/forgot-password")({
  head: () => pageHead("Forgot Password"),
  component: () => <AuthScreen kind="forgot" />,
});
