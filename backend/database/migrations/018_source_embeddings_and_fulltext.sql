-- 018: Hybrid retrieval foundations (Phase 2).
--  * MySQL FULLTEXT indexes so lexical search keeps working when the corpus outgrows
--    in-process scanning (verbatim chunks arrive in Phase 3).
--  * legal_source_embeddings: one multilingual vector per source / case brief / study topic.
--    Vectors are packed little-endian float32 (BLOB). content_hash lets `npm run db:embed:corpus`
--    re-embed only rows whose text changed; model + dimensions guard against mixing vector spaces.

ALTER TABLE legal_sources
  ADD FULLTEXT INDEX legal_sources_ft (title, short_label, citation, principle, ratio, excerpt);

ALTER TABLE case_briefs
  ADD FULLTEXT INDEX case_briefs_ft (case_name, citation, facts, holding, ratio_decidendi);

ALTER TABLE study_topics
  ADD FULLTEXT INDEX study_topics_ft (title, issue, rule_text);

CREATE TABLE IF NOT EXISTS legal_source_embeddings (
  ref_kind ENUM('source', 'brief', 'topic') NOT NULL,
  ref_id VARCHAR(64) NOT NULL,
  model VARCHAR(80) NOT NULL,
  dimensions SMALLINT UNSIGNED NOT NULL,
  content_hash CHAR(64) NOT NULL,
  embedding MEDIUMBLOB NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (ref_kind, ref_id, model),
  KEY legal_source_embeddings_model_idx (model)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Retrieval behaviour changed, so previously cached answers must not be served.
DELETE FROM ai_answer_cache;
