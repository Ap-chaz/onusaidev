-- 032: Align Usage & Cost free-tier student daily limit to 4 credits/day.

INSERT INTO usage_settings (id, student_daily_limit)
VALUES (1, 4)
ON DUPLICATE KEY UPDATE
  student_daily_limit = 4;
