-- 027: Unified Daily Study Credits (DSC), single-session anti-sharing,
-- zero-cost multi-account abuse guards, and global free-tier circuit breaker.

ALTER TABLE users
  ADD COLUMN plan_tier ENUM('free', 'exam_pass', 'semester_pass', 'annual_pro') NOT NULL DEFAULT 'free',
  ADD COLUMN plan_expires_at DATETIME(3) NULL,
  ADD COLUMN daily_credits_remaining INT NOT NULL DEFAULT 4,
  ADD COLUMN credits_reset_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  ADD COLUMN active_session_token VARCHAR(255) NULL,
  ADD COLUMN phone_number VARCHAR(20) NULL,
  ADD COLUMN normalized_email VARCHAR(255) NULL,
  ADD COLUMN device_hash VARCHAR(128) NULL,
  ADD COLUMN free_credits_eligible TINYINT(1) NOT NULL DEFAULT 1,
  ADD UNIQUE KEY users_phone_number_uq (phone_number),
  ADD UNIQUE KEY users_normalized_email_uq (normalized_email),
  ADD KEY users_device_hash_idx (device_hash);

UPDATE users
SET
  plan_tier = CASE UPPER(COALESCE(subscription_tier, 'FREE'))
    WHEN 'EXAM_CRUNCH' THEN 'exam_pass'
    WHEN 'EXAM_PASS' THEN 'exam_pass'
    WHEN 'SEMESTER_SCHOLAR' THEN 'semester_pass'
    WHEN 'SEMESTER_PASS' THEN 'semester_pass'
    WHEN 'INSTITUTIONAL' THEN 'annual_pro'
    WHEN 'ANNUAL_PRO' THEN 'annual_pro'
    WHEN 'PREMIUM' THEN 'annual_pro'
    ELSE 'free'
  END,
  daily_credits_remaining = CASE UPPER(COALESCE(subscription_tier, 'FREE'))
    WHEN 'EXAM_CRUNCH' THEN 25
    WHEN 'EXAM_PASS' THEN 25
    WHEN 'SEMESTER_SCHOLAR' THEN 25
    WHEN 'SEMESTER_PASS' THEN 25
    WHEN 'INSTITUTIONAL' THEN 40
    WHEN 'ANNUAL_PRO' THEN 40
    WHEN 'PREMIUM' THEN 40
    ELSE 4
  END,
  credits_reset_at = UTC_TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS platform_daily_usage (
  usage_date DATE NOT NULL,
  external_ai_calls INT NOT NULL DEFAULT 0,
  cached_hits INT NOT NULL DEFAULT 0,
  PRIMARY KEY (usage_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
