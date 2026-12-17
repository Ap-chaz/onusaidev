-- Track which bulk approval an answer came from so the last bulk approval can be undone safely.
ALTER TABLE reviewed_answers
  ADD COLUMN approval_batch_id VARCHAR(64) NULL AFTER approved_at,
  ADD KEY reviewed_answers_batch_idx (approval_batch_id);
