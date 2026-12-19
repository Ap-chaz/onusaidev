import { z } from "zod";

const KENYA_PHONE_RE = /^(?:\+?254|0)(?:7\d{8}|1\d{8})$/;

/**
 * Normalize Kenyan phone input to `2547XXXXXXXX` / `2541XXXXXXXX`.
 *
 * @param {string} raw
 */
export function normalizeKenyanPhone(raw) {
  const compact = raw.replace(/[\s\-()]/g, "");
  if (!KENYA_PHONE_RE.test(compact)) return null;
  if (compact.startsWith("+254")) return compact.slice(1);
  if (compact.startsWith("254")) return compact;
  return `254${compact.slice(1)}`;
}

export const stkCheckoutSchema = z.object({
  phone: z
    .string()
    .trim()
    .refine((v) => normalizeKenyanPhone(v) !== null, {
      message: "Enter a valid Kenyan mobile number (e.g. 07XX XXX XXX or +254 7XX XXX XXX).",
    }),
  plan: z.enum([
    "topup_15",
    "exam_pass",
    "semester_pass",
    "annual_pro",
    "exam_crunch",
    "semester_scholar",
  ]),
  billingCycle: z.enum(["monthly", "exam_season"]).optional().default("monthly"),
});

export const checkoutIdParamSchema = z.object({
  checkoutId: z.string().trim().min(1).max(80),
});
