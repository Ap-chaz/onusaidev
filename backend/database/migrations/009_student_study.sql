-- 009: Student Study Modules: curriculum/reference tables, per-user study state, and study groups.

CREATE TABLE IF NOT EXISTS study_units (
  id VARCHAR(64) NOT NULL,
  slug VARCHAR(80) NOT NULL,
  name VARCHAR(160) NOT NULL,
  code VARCHAR(60) NOT NULL,
  level VARCHAR(16) NOT NULL,
  description TEXT NOT NULL,
  topics_json JSON NOT NULL,
  document_count INT UNSIGNED NOT NULL DEFAULT 0,
  sort_order INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY study_units_slug_key (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS legal_sources (
  id VARCHAR(64) NOT NULL,
  title VARCHAR(240) NOT NULL,
  short_label VARCHAR(120) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  source_type VARCHAR(30) NOT NULL,
  citation VARCHAR(200) NOT NULL,
  doc_year SMALLINT UNSIGNED NOT NULL,
  paragraph_ref VARCHAR(200) NOT NULL,
  excerpt TEXT NOT NULL,
  source_url VARCHAR(500) NOT NULL,
  treatment_status VARCHAR(30) NOT NULL,
  treatment_note VARCHAR(500) NULL,
  principle VARCHAR(500) NULL,
  ratio TEXT NULL,
  section_ref VARCHAR(200) NULL,
  verified TINYINT(1) NOT NULL DEFAULT 1,
  last_checked_at DATE NOT NULL,
  PRIMARY KEY (id),
  KEY legal_sources_unit_idx (unit_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS case_briefs (
  id VARCHAR(64) NOT NULL,
  case_name VARCHAR(240) NOT NULL,
  citation VARCHAR(200) NOT NULL,
  court VARCHAR(160) NOT NULL,
  doc_year SMALLINT UNSIGNED NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  facts TEXT NOT NULL,
  procedural_history TEXT NOT NULL,
  issues_json JSON NOT NULL,
  holding TEXT NOT NULL,
  ratio_decidendi TEXT NOT NULL,
  statutes_cited_json JSON NOT NULL,
  source_url VARCHAR(500) NOT NULL,
  treatment_status VARCHAR(30) NOT NULL,
  treatment_note VARCHAR(500) NULL,
  last_checked_at DATE NOT NULL,
  PRIMARY KEY (id),
  KEY case_briefs_unit_idx (unit_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS brief_endorsements (
  brief_id VARCHAR(64) NOT NULL,
  reviewer_id CHAR(36) NULL,
  reviewer_label VARCHAR(200) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (brief_id),
  CONSTRAINT brief_endorsements_brief_fk FOREIGN KEY (brief_id)
    REFERENCES case_briefs (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT brief_endorsements_reviewer_fk FOREIGN KEY (reviewer_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS citation_graph_nodes (
  id VARCHAR(64) NOT NULL,
  label VARCHAR(200) NOT NULL,
  citation VARCHAR(200) NOT NULL,
  court VARCHAR(160) NULL,
  doc_year SMALLINT UNSIGNED NULL,
  treatment_status VARCHAR(30) NULL,
  summary TEXT NOT NULL,
  brief_id VARCHAR(64) NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS citation_graph_edges (
  id CHAR(36) NOT NULL,
  from_node_id VARCHAR(64) NOT NULL,
  to_node_id VARCHAR(64) NOT NULL,
  relation VARCHAR(30) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY citation_graph_edges_uniq (from_node_id, to_node_id, relation),
  KEY citation_graph_edges_from_idx (from_node_id),
  KEY citation_graph_edges_to_idx (to_node_id),
  CONSTRAINT citation_graph_edges_from_fk FOREIGN KEY (from_node_id)
    REFERENCES citation_graph_nodes (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT citation_graph_edges_to_fk FOREIGN KEY (to_node_id)
    REFERENCES citation_graph_nodes (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_topics (
  id VARCHAR(64) NOT NULL,
  title VARCHAR(200) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  source_ids_json JSON NOT NULL,
  issue TEXT NOT NULL,
  rule_text TEXT NOT NULL,
  application_text TEXT NOT NULL,
  bench_json JSON NOT NULL,
  counter_json JSON NOT NULL,
  PRIMARY KEY (id),
  KEY study_topics_unit_idx (unit_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quiz_questions (
  id VARCHAR(64) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  topic VARCHAR(160) NOT NULL,
  q_type VARCHAR(16) NOT NULL,
  source_id VARCHAR(64) NOT NULL,
  prompt TEXT NOT NULL,
  options_json JSON NULL,
  correct_option VARCHAR(16) NULL,
  key_points_json JSON NULL,
  explanation TEXT NOT NULL,
  expected_answer TEXT NOT NULL,
  sort_order INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY quiz_questions_unit_idx (unit_id, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS past_papers (
  id VARCHAR(64) NOT NULL,
  title VARCHAR(200) NOT NULL,
  institution VARCHAR(160) NOT NULL,
  exam_year SMALLINT UNSIGNED NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  level VARCHAR(16) NOT NULL,
  marks SMALLINT UNSIGNED NOT NULL,
  question_text TEXT NOT NULL,
  authorities_json JSON NOT NULL,
  outline_json JSON NOT NULL,
  PRIMARY KEY (id),
  KEY past_papers_unit_idx (unit_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Per-user persisted study data (scoped strictly to user_id; deleted with account)

CREATE TABLE IF NOT EXISTS study_bookmarks (
  user_id CHAR(36) NOT NULL,
  source_id VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, source_id),
  CONSTRAINT study_bookmarks_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_offline_sources (
  user_id CHAR(36) NOT NULL,
  source_id VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, source_id),
  CONSTRAINT study_offline_sources_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_notes (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  target_id VARCHAR(64) NOT NULL,
  target_label VARCHAR(240) NOT NULL,
  body TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY study_notes_user_created_idx (user_id, created_at),
  CONSTRAINT study_notes_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_offline_packs (
  user_id CHAR(36) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  unit_name VARCHAR(160) NOT NULL,
  brief_count INT UNSIGNED NOT NULL DEFAULT 0,
  size_kb DECIMAL(8,1) NOT NULL DEFAULT 0.0,
  saved_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, unit_id),
  CONSTRAINT study_offline_packs_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_studied_briefs (
  user_id CHAR(36) NOT NULL,
  brief_id VARCHAR(64) NOT NULL,
  studied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, brief_id),
  CONSTRAINT study_studied_briefs_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS flashcards (
  user_id CHAR(36) NOT NULL,
  id VARCHAR(80) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  front TEXT NOT NULL,
  back_ratio TEXT NOT NULL,
  back_section VARCHAR(200) NULL,
  back_citation VARCHAR(240) NOT NULL,
  source_id VARCHAR(64) NULL,
  is_custom TINYINT(1) NOT NULL DEFAULT 0,
  due_at DATETIME(3) NOT NULL,
  interval_days INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, id),
  KEY flashcards_user_due_idx (user_id, due_at),
  CONSTRAINT flashcards_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  question_id VARCHAR(64) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  is_correct TINYINT(1) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY quiz_attempts_user_unit_idx (user_id, unit_id, created_at),
  CONSTRAINT quiz_attempts_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_activity_days (
  user_id CHAR(36) NOT NULL,
  activity_date DATE NOT NULL,
  PRIMARY KEY (user_id, activity_date),
  CONSTRAINT study_activity_days_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Collaborative Study Groups

CREATE TABLE IF NOT EXISTS study_groups (
  id CHAR(36) NOT NULL,
  name VARCHAR(160) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  invite_code VARCHAR(24) NOT NULL,
  owner_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY study_groups_invite_code_key (invite_code),
  CONSTRAINT study_groups_owner_fk FOREIGN KEY (owner_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_group_members (
  group_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  member_role VARCHAR(20) NOT NULL DEFAULT 'member',
  joined_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (group_id, user_id),
  KEY study_group_members_user_idx (user_id),
  CONSTRAINT study_group_members_group_fk FOREIGN KEY (group_id)
    REFERENCES study_groups (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT study_group_members_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_group_readings (
  id CHAR(36) NOT NULL,
  group_id CHAR(36) NOT NULL,
  title VARCHAR(240) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY study_group_readings_group_idx (group_id, created_at),
  CONSTRAINT study_group_readings_group_fk FOREIGN KEY (group_id)
    REFERENCES study_groups (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_group_reading_done (
  reading_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  done_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (reading_id, user_id),
  CONSTRAINT study_group_reading_done_reading_fk FOREIGN KEY (reading_id)
    REFERENCES study_group_readings (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT study_group_reading_done_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_group_notes (
  id CHAR(36) NOT NULL,
  group_id CHAR(36) NOT NULL,
  author_id CHAR(36) NULL,
  author_name VARCHAR(160) NOT NULL,
  brief_id VARCHAR(64) NULL,
  body TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY study_group_notes_group_idx (group_id, created_at),
  CONSTRAINT study_group_notes_group_fk FOREIGN KEY (group_id)
    REFERENCES study_groups (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT study_group_notes_author_fk FOREIGN KEY (author_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_group_messages (
  id CHAR(36) NOT NULL,
  group_id CHAR(36) NOT NULL,
  author_id CHAR(36) NULL,
  author_name VARCHAR(160) NOT NULL,
  body TEXT NOT NULL,
  source_id VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY study_group_messages_group_idx (group_id, created_at),
  CONSTRAINT study_group_messages_group_fk FOREIGN KEY (group_id)
    REFERENCES study_groups (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT study_group_messages_author_fk FOREIGN KEY (author_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_group_cards (
  id CHAR(36) NOT NULL,
  group_id CHAR(36) NOT NULL,
  author_id CHAR(36) NULL,
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY study_group_cards_group_idx (group_id, created_at),
  CONSTRAINT study_group_cards_group_fk FOREIGN KEY (group_id)
    REFERENCES study_groups (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT study_group_cards_author_fk FOREIGN KEY (author_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_group_card_reviews (
  card_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  is_correct TINYINT(1) NOT NULL,
  reviewed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (card_id, user_id),
  CONSTRAINT study_group_card_reviews_card_fk FOREIGN KEY (card_id)
    REFERENCES study_group_cards (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT study_group_card_reviews_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_group_moots (
  id CHAR(36) NOT NULL,
  group_id CHAR(36) NOT NULL,
  problem_id VARCHAR(64) NOT NULL,
  title VARCHAR(200) NOT NULL,
  issue TEXT NOT NULL,
  seat_appellant CHAR(36) NULL,
  seat_respondent CHAR(36) NULL,
  seat_bench CHAR(36) NULL,
  total_turns TINYINT UNSIGNED NOT NULL DEFAULT 4,
  status VARCHAR(20) NOT NULL DEFAULT 'setup',
  verdict_appellant_score TINYINT UNSIGNED NULL,
  verdict_respondent_score TINYINT UNSIGNED NULL,
  verdict_comment TEXT NULL,
  verdict_winner VARCHAR(20) NULL,
  verdict_demo_draft TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY study_group_moots_group_idx (group_id, created_at),
  CONSTRAINT study_group_moots_group_fk FOREIGN KEY (group_id)
    REFERENCES study_groups (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_group_moot_turns (
  id CHAR(36) NOT NULL,
  moot_id CHAR(36) NOT NULL,
  turn_number TINYINT UNSIGNED NOT NULL,
  side VARCHAR(20) NOT NULL,
  author_id CHAR(36) NULL,
  body TEXT NOT NULL,
  bench_question TEXT NOT NULL,
  is_demo_draft TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY study_group_moot_turns_uniq (moot_id, turn_number),
  CONSTRAINT study_group_moot_turns_moot_fk FOREIGN KEY (moot_id)
    REFERENCES study_group_moots (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
