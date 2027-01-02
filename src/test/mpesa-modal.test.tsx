import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MpesaModal } from "@/components/settings/mpesa-modal";
import { api } from "@/services/api";
import type { MpesaPaymentStatus } from "@/types/api";

const base = { checkoutId: "ws_1", plan: "exam_pass" as const, amountKes: 149 };
const pending: MpesaPaymentStatus = { ...base, state: "pending", message: "Enter your PIN" };
const paid: MpesaPaymentStatus = { ...base, state: "completed", message: "Payment confirmed" };

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom has no dialog methods.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("shows success and unlocks the plan once, without a click", async () => {
  vi.spyOn(api, "initiateStk").mockResolvedValue(pending);
  const check = vi
    .spyOn(api, "getStkStatus")
    .mockResolvedValueOnce(pending)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(paid);
  const onPaid = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MpesaModal initial="exam_pass" onClose={() => {}} onPaid={onPaid} />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("Safaricom number"), { target: { value: "0712345678" } });
  await act(async () => {
    fireEvent.click(screen.getByText("Send STK push"));
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(screen.getByText(/Enter your PIN/)).toBeTruthy();
  expect(onPaid).not.toHaveBeenCalled();

  await act(async () => void (await vi.advanceTimersByTimeAsync(30_000)));
  expect(screen.getByText("Payment confirmed")).toBeTruthy();
  expect(onPaid).toHaveBeenCalledTimes(1);
  expect(check).toHaveBeenCalledTimes(3);
});
