-- 029: Cache verified IRAC solutions on past_papers for zero-cost reuse.

ALTER TABLE past_papers
  ADD COLUMN cached_irac_solution LONGTEXT NULL,
  ADD COLUMN cached_at DATETIME NULL;
