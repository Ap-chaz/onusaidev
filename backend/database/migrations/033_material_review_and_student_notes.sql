-- 033: Material review workflow, uploader role tracking, and indexing status.

ALTER TABLE materials
  ADD COLUMN review_status ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'APPROVED' AFTER status,
  ADD COLUMN rejection_reason VARCHAR(500) NULL AFTER review_status,
  ADD COLUMN reviewed_by CHAR(36) NULL AFTER rejection_reason,
  ADD COLUMN reviewed_at DATETIME(3) NULL AFTER reviewed_by,
  ADD COLUMN uploader_role ENUM('STUDENT', 'LECTURER', 'ADMIN') NOT NULL DEFAULT 'ADMIN' AFTER created_by,
  ADD COLUMN indexing_status ENUM('NONE', 'INDEXED', 'NEEDS_OCR', 'FAILED') NOT NULL DEFAULT 'NONE' AFTER uploader_role,
  ADD COLUMN indexing_error VARCHAR(500) NULL AFTER indexing_status,
  ADD KEY materials_review_queue_idx (review_status, status, deleted_at),
  ADD CONSTRAINT materials_reviewed_by_fk FOREIGN KEY (reviewed_by)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE;
