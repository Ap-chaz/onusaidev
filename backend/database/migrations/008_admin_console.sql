-- 008: Admin console corpus registry, flag queue, evaluation suite, usage controls, and institution billing.

CREATE TABLE IF NOT EXISTS corpus_documents (
  id VARCHAR(64) NOT NULL,
  title VARCHAR(240) NOT NULL,
  doc_type VARCHAR(20) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  citation VARCHAR(200) NOT NULL,
  court_or_body VARCHAR(160) NOT NULL,
  doc_year SMALLINT UNSIGNED NOT NULL,
  licence_note VARCHAR(300) NOT NULL,
  source_url VARCHAR(500) NULL,
  chunk_count INT UNSIGNED NOT NULL DEFAULT 0,
  last_checked_at DATE NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'pending_review',
  treatment VARCHAR(30) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY corpus_documents_unit_status_idx (unit_id, status),
  KEY corpus_documents_type_status_idx (doc_type, status),
  KEY corpus_documents_created_idx (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS corpus_document_history (
  id CHAR(36) NOT NULL,
  document_id VARCHAR(64) NOT NULL,
  actor_id CHAR(36) NULL,
  actor_name VARCHAR(160) NOT NULL,
  change_summary VARCHAR(500) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY corpus_doc_history_doc_created_idx (document_id, created_at),
  CONSTRAINT corpus_doc_history_doc_fk FOREIGN KEY (document_id)
    REFERENCES corpus_documents (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT corpus_doc_history_actor_fk FOREIGN KEY (actor_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS corpus_sync_logs (
  id CHAR(36) NOT NULL,
  ran_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  status VARCHAR(20) NOT NULL,
  added_count INT UNSIGNED NOT NULL DEFAULT 0,
  updated_count INT UNSIGNED NOT NULL DEFAULT 0,
  note VARCHAR(500) NOT NULL,
  PRIMARY KEY (id),
  KEY corpus_sync_logs_ran_idx (ran_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS flagged_answers (
  id CHAR(36) NOT NULL,
  message_id VARCHAR(100) NOT NULL,
  question VARCHAR(500) NOT NULL,
  answer_preview TEXT NOT NULL,
  reason VARCHAR(40) NOT NULL,
  student_notes VARCHAR(1000) NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  reviewer_note VARCHAR(1000) NULL,
  classification VARCHAR(30) NULL,
  added_to_eval TINYINT(1) NOT NULL DEFAULT 0,
  assignee_id CHAR(36) NULL,
  assignee_name VARCHAR(160) NULL,
  created_by_id CHAR(36) NULL,
  resolved_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY flagged_answers_status_created_idx (status, created_at),
  KEY flagged_answers_assignee_idx (assignee_id),
  CONSTRAINT flagged_answers_assignee_fk FOREIGN KEY (assignee_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT flagged_answers_creator_fk FOREIGN KEY (created_by_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS eval_cases (
  id VARCHAR(80) NOT NULL,
  question VARCHAR(500) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  expected_key VARCHAR(120) NOT NULL,
  match_keywords VARCHAR(300) NOT NULL DEFAULT '',
  origin VARCHAR(20) NOT NULL DEFAULT 'suite',
  flag_id CHAR(36) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY eval_cases_flag_key (flag_id),
  KEY eval_cases_active_origin_idx (active, origin),
  CONSTRAINT eval_cases_flag_fk FOREIGN KEY (flag_id)
    REFERENCES flagged_answers (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS eval_runs (
  id CHAR(36) NOT NULL,
  ran_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  triggered_by_id CHAR(36) NULL,
  total_cases INT UNSIGNED NOT NULL,
  passed_cases INT UNSIGNED NOT NULL,
  pass_rate DECIMAL(5,1) NOT NULL,
  PRIMARY KEY (id),
  KEY eval_runs_ran_idx (ran_at),
  CONSTRAINT eval_runs_actor_fk FOREIGN KEY (triggered_by_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS eval_run_results (
  id CHAR(36) NOT NULL,
  run_id CHAR(36) NOT NULL,
  case_key VARCHAR(80) NOT NULL,
  question VARCHAR(500) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  expected_key VARCHAR(120) NOT NULL,
  actual_key VARCHAR(120) NOT NULL,
  passed TINYINT(1) NOT NULL,
  origin VARCHAR(20) NOT NULL DEFAULT 'suite',
  PRIMARY KEY (id),
  KEY eval_run_results_run_idx (run_id),
  CONSTRAINT eval_run_results_run_fk FOREIGN KEY (run_id)
    REFERENCES eval_runs (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS usage_settings (
  id TINYINT UNSIGNED NOT NULL,
  daily_budget_kes INT UNSIGNED NOT NULL DEFAULT 2500,
  alert_threshold_pct TINYINT UNSIGNED NOT NULL DEFAULT 80,
  student_daily_limit INT UNSIGNED NOT NULL DEFAULT 20,
  lecturer_daily_limit INT UNSIGNED NOT NULL DEFAULT 100,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO usage_settings (id) VALUES (1);

CREATE TABLE IF NOT EXISTS ai_usage_daily (
  usage_date DATE NOT NULL,
  total_queries INT UNSIGNED NOT NULL DEFAULT 0,
  cached_queries INT UNSIGNED NOT NULL DEFAULT 0,
  spend_kes INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (usage_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_daily_usage (
  usage_date DATE NOT NULL,
  user_id CHAR(36) NOT NULL,
  queries_used INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (usage_date, user_id),
  CONSTRAINT user_daily_usage_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS institution_accounts (
  institution_id CHAR(36) NOT NULL,
  plan VARCHAR(20) NOT NULL DEFAULT 'free',
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  seat_limit INT UNSIGNED NOT NULL DEFAULT 50,
  queries_30d INT UNSIGNED NOT NULL DEFAULT 0,
  contact VARCHAR(191) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (institution_id),
  CONSTRAINT institution_accounts_inst_fk FOREIGN KEY (institution_id)
    REFERENCES institutions (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
