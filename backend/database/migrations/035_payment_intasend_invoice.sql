-- 035: Keep IntaSend's invoice id so a payment can be checked when its webhook never arrives.

ALTER TABLE payment_transactions
  ADD COLUMN intasend_invoice_id VARCHAR(64) NULL AFTER checkout_id;
