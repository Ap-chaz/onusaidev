-- 019: Verbatim text chunks for lecturer PDFs marked for the corpus.
-- Chunks are stored only for review; they are not used by retrieval or embeddings.

CREATE TABLE IF NOT EXISTS lecturer_document_chunks (
  id CHAR(36) NOT NULL,
  document_id VARCHAR(64) NOT NULL,
  source_file VARCHAR(255) NOT NULL,
  page_number INT UNSIGNED NOT NULL DEFAULT 0,
  chunk_order INT UNSIGNED NOT NULL DEFAULT 0,
  content MEDIUMTEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'verbatim',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY lecturer_document_chunks_doc_idx (document_id, chunk_order),
  KEY lecturer_document_chunks_doc_status_idx (document_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
