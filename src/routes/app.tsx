import { createFileRoute } from "@tanstack/react-router";
import { AuthGate } from "@/components/auth";
import { AppShell } from "@/components/shell";
export const Route = createFileRoute("/app")({
  component: () => (
    <AuthGate>
      <AppShell />
    </AuthGate>
  ),
});
