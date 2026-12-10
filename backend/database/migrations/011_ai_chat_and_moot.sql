-- 011: Legal AI Foundation: persistent tutor chats, messages, solo moot sessions, and AI evaluation records.

CREATE TABLE IF NOT EXISTS ai_chat_sessions (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  title VARCHAR(200) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ai_chat_sessions_user_updated_idx (user_id, updated_at),
  CONSTRAINT ai_chat_sessions_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_chat_messages (
  id CHAR(36) NOT NULL,
  chat_id CHAR(36) NOT NULL,
  role VARCHAR(20) NOT NULL,
  content_markdown MEDIUMTEXT NOT NULL,
  mode VARCHAR(30) NULL,
  unit_id VARCHAR(64) NULL,
  language VARCHAR(10) NULL,
  sources_json JSON NULL,
  verification_json JSON NULL,
  topic_id VARCHAR(64) NULL,
  flagged TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ai_chat_messages_chat_created_idx (chat_id, created_at),
  CONSTRAINT ai_chat_messages_chat_fk FOREIGN KEY (chat_id)
    REFERENCES ai_chat_sessions (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS moot_sessions (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  problem_id VARCHAR(64) NOT NULL,
  title VARCHAR(200) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  side VARCHAR(20) NOT NULL,
  issue TEXT NOT NULL,
  total_rounds TINYINT UNSIGNED NOT NULL DEFAULT 3,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  authorities_json JSON NOT NULL,
  scorecard_json JSON NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY moot_sessions_user_created_idx (user_id, created_at),
  CONSTRAINT moot_sessions_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS moot_rounds (
  id CHAR(36) NOT NULL,
  session_id CHAR(36) NOT NULL,
  round_number TINYINT UNSIGNED NOT NULL,
  submission TEXT NOT NULL,
  opposing_argument TEXT NOT NULL,
  bench_question TEXT NOT NULL,
  authorities_used_json JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY moot_rounds_session_round_key (session_id, round_number),
  CONSTRAINT moot_rounds_session_fk FOREIGN KEY (session_id)
    REFERENCES moot_sessions (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_evaluation_records (
  id CHAR(36) NOT NULL,
  chat_id CHAR(36) NULL,
  message_id CHAR(36) NULL,
  user_id CHAR(36) NULL,
  provider VARCHAR(40) NOT NULL,
  model_name VARCHAR(80) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  mode VARCHAR(30) NOT NULL,
  retrieved_source_ids_json JSON NOT NULL,
  verification_status VARCHAR(20) NOT NULL,
  latency_ms INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ai_eval_records_user_idx (user_id, created_at),
  CONSTRAINT ai_eval_records_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
