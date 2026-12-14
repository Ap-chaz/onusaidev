-- 017: Add multi-jurisdiction and authority weight metadata to legal_sources and case_briefs,
-- backfill existing foreign/comparative/doctrinal rows, and clear ai_answer_cache.

ALTER TABLE legal_sources
  ADD COLUMN jurisdiction VARCHAR(32) NOT NULL DEFAULT 'KE' AFTER court,
  ADD COLUMN authority_weight VARCHAR(40) NOT NULL DEFAULT 'binding_kenya' AFTER jurisdiction,
  ADD INDEX legal_sources_jurisdiction_idx (jurisdiction),
  ADD INDEX legal_sources_authority_weight_idx (authority_weight);

ALTER TABLE case_briefs
  ADD COLUMN jurisdiction VARCHAR(32) NOT NULL DEFAULT 'KE' AFTER court,
  ADD COLUMN authority_weight VARCHAR(40) NOT NULL DEFAULT 'binding_kenya' AFTER jurisdiction,
  ADD INDEX case_briefs_jurisdiction_idx (jurisdiction),
  ADD INDEX case_briefs_authority_weight_idx (authority_weight);

-- Backfill legal_sources
UPDATE legal_sources
SET jurisdiction = 'UK',
    authority_weight = 'received_common_law'
WHERE LOWER(source_url) LIKE '%bailii.org%'
   OR LOWER(source_url) LIKE '%legislation.gov.uk%';

UPDATE legal_sources
SET jurisdiction = 'AU',
    authority_weight = 'persuasive_comparative'
WHERE LOWER(source_url) LIKE '%austlii.edu.au%';

UPDATE legal_sources
SET jurisdiction = 'COMPARATIVE',
    authority_weight = 'doctrinal_theory'
WHERE source_type = 'theory';

-- Backfill case_briefs
UPDATE case_briefs
SET jurisdiction = 'UK',
    authority_weight = 'received_common_law'
WHERE LOWER(source_url) LIKE '%bailii.org%'
   OR LOWER(source_url) LIKE '%legislation.gov.uk%';

UPDATE case_briefs
SET jurisdiction = 'AU',
    authority_weight = 'persuasive_comparative'
WHERE LOWER(source_url) LIKE '%austlii.edu.au%';

-- Invalidate cached AI answers so new jurisdiction/authority-weight metadata is included
DELETE FROM ai_answer_cache;
