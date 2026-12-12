-- 015: Pre-written draft-and-review workflow for question bank answers + corpus learning suggestions.

CREATE TABLE IF NOT EXISTS reviewed_answers (
  id VARCHAR(64) NOT NULL,
  question_id VARCHAR(64) NOT NULL,
  question_hash CHAR(64) NOT NULL,
  question_text TEXT NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  mode VARCHAR(30) NOT NULL DEFAULT 'exam_answer',
  status ENUM('draft','approved','needs_fix','held') NOT NULL DEFAULT 'draft',
  answer_markdown MEDIUMTEXT NOT NULL,
  sources_json JSON NOT NULL,
  reasoning_check VARCHAR(30) NOT NULL DEFAULT 'not_run',
  gaps_json JSON NOT NULL,
  model_used VARCHAR(120) NOT NULL,
  drafted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  reviewer_note TEXT NULL,
  corrected_answer_markdown MEDIUMTEXT NULL,
  approved_by VARCHAR(160) NULL,
  approved_at DATETIME(3) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY reviewed_answers_question_id_key (question_id),
  KEY reviewed_answers_hash_idx (question_hash),
  KEY reviewed_answers_unit_status_idx (unit_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS corpus_suggestions (
  id VARCHAR(64) NOT NULL,
  question_id VARCHAR(64) NOT NULL,
  unit_id VARCHAR(64) NULL,
  doctrine_topic VARCHAR(160) NULL,
  note TEXT NOT NULL,
  created_by VARCHAR(160) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY corpus_suggestions_question_idx (question_id),
  KEY corpus_suggestions_created_idx (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
