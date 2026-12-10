import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/onus";
import { PricingView } from "@/components/pricing-view";

export const Route = createFileRoute("/app/pricing")({
  head: () => pageHead("Plans & Pricing"),
  component: PricingView,
});
