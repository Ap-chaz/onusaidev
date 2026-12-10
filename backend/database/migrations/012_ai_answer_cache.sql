-- 012: Grounded AI tutor answer cache for sub-50ms repeat responses and reduced token spend.

CREATE TABLE IF NOT EXISTS ai_answer_cache (
  cache_key CHAR(64) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  mode VARCHAR(30) NOT NULL,
  language VARCHAR(10) NOT NULL,
  provider VARCHAR(40) NOT NULL,
  model_name VARCHAR(80) NOT NULL,
  content_markdown MEDIUMTEXT NOT NULL,
  verification_json JSON NOT NULL,
  hit_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at DATETIME(3) NOT NULL,
  PRIMARY KEY (cache_key),
  KEY ai_answer_cache_expires_idx (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
