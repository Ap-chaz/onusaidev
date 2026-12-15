-- SM-2 spaced repetition state + corpus-sync bookkeeping for flashcards.
ALTER TABLE flashcards
  ADD COLUMN ease_factor DECIMAL(4,2) NOT NULL DEFAULT 2.50,
  ADD COLUMN repetitions INT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN lapses INT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN last_reviewed_at DATETIME(3) NULL,
  ADD COLUMN first_reviewed_at DATETIME(3) NULL,
  ADD COLUMN content_hash CHAR(16) NULL,
  ADD COLUMN pinned TINYINT(1) NOT NULL DEFAULT 0;

-- Existing cards that were already rated (interval > 0) count as learned once.
UPDATE flashcards
   SET repetitions = 1, last_reviewed_at = due_at, first_reviewed_at = created_at
 WHERE interval_days > 0;

-- Cards the student explicitly asked for (custom, from an answer or brief) skip the daily new-card limit.
UPDATE flashcards SET pinned = 1 WHERE is_custom = 1;
