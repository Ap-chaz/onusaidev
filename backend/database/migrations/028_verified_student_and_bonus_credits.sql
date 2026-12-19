-- 028: Open Onus Connect with Verified Student badge, Student ID proof upload,
-- university/study-year tags, and non-expiring bonus credits for KES 50 Quick Top-Up.

ALTER TABLE users
  ADD COLUMN institution VARCHAR(100) NULL,
  ADD COLUMN study_year VARCHAR(30) NULL,
  ADD COLUMN is_verified_student TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN student_id_proof_url VARCHAR(255) NULL,
  ADD COLUMN bonus_credits INT NOT NULL DEFAULT 0;

UPDATE users
SET is_verified_student = 1
WHERE LOWER(email) LIKE '%.ac.ke';
