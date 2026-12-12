-- 016: Add court column to legal_sources so English/foreign common law cases display their court instead of Parliament of Kenya.

ALTER TABLE legal_sources
  ADD COLUMN court VARCHAR(160) NULL AFTER citation;
