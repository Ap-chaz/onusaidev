-- 013: Production billing, subscriptions, and M-Pesa transaction history.

CREATE TABLE IF NOT EXISTS subscriptions (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  plan_id VARCHAR(40) NOT NULL,
  billing_cycle VARCHAR(20) NOT NULL DEFAULT 'monthly',
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  amount_kes INT UNSIGNED NOT NULL DEFAULT 0,
  starts_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at DATETIME(3) NULL,
  cancelled_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY subscriptions_user_status_idx (user_id, status, expires_at),
  CONSTRAINT subscriptions_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_transactions (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  checkout_id VARCHAR(80) NOT NULL,
  plan_id VARCHAR(40) NOT NULL,
  billing_cycle VARCHAR(20) NOT NULL DEFAULT 'monthly',
  phone_number VARCHAR(20) NOT NULL,
  amount_kes INT UNSIGNED NOT NULL,
  provider VARCHAR(30) NOT NULL DEFAULT 'mpesa',
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  mpesa_receipt VARCHAR(64) NULL,
  status_message VARCHAR(255) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY payment_transactions_checkout_key (checkout_id),
  KEY payment_transactions_user_created_idx (user_id, created_at),
  CONSTRAINT payment_transactions_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
