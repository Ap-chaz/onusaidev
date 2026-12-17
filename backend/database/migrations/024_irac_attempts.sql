-- 024: Persist student IRAC practice attempts so students can review past questions, answers, and examiner feedback.

CREATE TABLE IF NOT EXISTS irac_attempts (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  paper_id VARCHAR(64) NULL,
  unit_id VARCHAR(64) NOT NULL,
  question_text TEXT NOT NULL,
  answer_text TEXT NOT NULL,
  band VARCHAR(64) NOT NULL,
  score SMALLINT UNSIGNED NOT NULL,
  out_of SMALLINT UNSIGNED NOT NULL,
  review_json JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY irac_attempts_user_created_idx (user_id, created_at),
  CONSTRAINT irac_attempts_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
