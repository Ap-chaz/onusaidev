-- 010: Lecturer Portal classes, privacy-gated students, assignments, exams, marking queue, brief reviews, materials, announcements, and settings.

CREATE TABLE IF NOT EXISTS lecturer_classes (
  id CHAR(36) NOT NULL,
  owner_id CHAR(36) NULL,
  name VARCHAR(160) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  institution VARCHAR(160) NOT NULL,
  join_code VARCHAR(24) NOT NULL,
  archived TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY lecturer_classes_join_code_key (join_code),
  KEY lecturer_classes_owner_idx (owner_id),
  CONSTRAINT lecturer_classes_owner_fk FOREIGN KEY (owner_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lecturer_class_students (
  id VARCHAR(64) NOT NULL,
  class_id CHAR(36) NOT NULL,
  label VARCHAR(160) NOT NULL,
  email VARCHAR(191) NULL,
  shares_data TINYINT(1) NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  mastery_pct TINYINT UNSIGNED NOT NULL DEFAULT 50,
  last_active_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY lecturer_class_students_class_idx (class_id),
  CONSTRAINT lecturer_class_students_class_fk FOREIGN KEY (class_id)
    REFERENCES lecturer_classes (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lecturer_assignments (
  id CHAR(36) NOT NULL,
  class_id CHAR(36) NOT NULL,
  title VARCHAR(200) NOT NULL,
  instructions TEXT NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  case_ids_json JSON NOT NULL,
  statutes_json JSON NOT NULL,
  reading_list_json JSON NOT NULL,
  past_paper_id VARCHAR(64) NULL,
  due_at DATETIME(3) NOT NULL,
  release_at DATETIME(3) NOT NULL,
  late_policy VARCHAR(20) NOT NULL DEFAULT 'closed',
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  started_count INT UNSIGNED NOT NULL DEFAULT 0,
  completed_count INT UNSIGNED NOT NULL DEFAULT 0,
  nudged_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY lecturer_assignments_class_idx (class_id, due_at),
  CONSTRAINT lecturer_assignments_class_fk FOREIGN KEY (class_id)
    REFERENCES lecturer_classes (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lecturer_exams (
  id CHAR(36) NOT NULL,
  class_id CHAR(36) NOT NULL,
  title VARCHAR(200) NOT NULL,
  duration_mins SMALLINT UNSIGNED NOT NULL DEFAULT 90,
  paper_ids_json JSON NOT NULL,
  custom_questions_json JSON NOT NULL,
  total_marks SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  released_at DATETIME(3) NULL,
  scores_json JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY lecturer_exams_class_idx (class_id),
  CONSTRAINT lecturer_exams_class_fk FOREIGN KEY (class_id)
    REFERENCES lecturer_classes (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lecturer_submissions (
  id CHAR(36) NOT NULL,
  class_id CHAR(36) NOT NULL,
  student_label VARCHAR(160) NOT NULL,
  kind VARCHAR(20) NOT NULL DEFAULT 'irac',
  prompt VARCHAR(300) NOT NULL,
  answer_text TEXT NOT NULL,
  ai_mark SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  max_mark SMALLINT UNSIGNED NOT NULL DEFAULT 20,
  ai_comment TEXT NOT NULL,
  submitted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  lecturer_mark SMALLINT UNSIGNED NULL,
  lecturer_comment TEXT NULL,
  marked_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY lecturer_submissions_class_idx (class_id, submitted_at),
  CONSTRAINT lecturer_submissions_class_fk FOREIGN KEY (class_id)
    REFERENCES lecturer_classes (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lecturer_brief_reviews (
  brief_id VARCHAR(64) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  history_json JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (brief_id),
  CONSTRAINT lecturer_brief_reviews_brief_fk FOREIGN KEY (brief_id)
    REFERENCES case_briefs (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lecturer_materials (
  id CHAR(36) NOT NULL,
  class_id CHAR(36) NOT NULL,
  title VARCHAR(240) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'uploaded',
  uploaded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY lecturer_materials_class_idx (class_id, uploaded_at),
  CONSTRAINT lecturer_materials_class_fk FOREIGN KEY (class_id)
    REFERENCES lecturer_classes (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lecturer_announcements (
  id CHAR(36) NOT NULL,
  class_id CHAR(36) NOT NULL,
  title VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  pinned TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY lecturer_announcements_class_idx (class_id, created_at),
  CONSTRAINT lecturer_announcements_class_fk FOREIGN KEY (class_id)
    REFERENCES lecturer_classes (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lecturer_settings (
  user_id CHAR(36) NOT NULL,
  display_name VARCHAR(160) NOT NULL,
  title VARCHAR(80) NOT NULL DEFAULT 'Lecturer',
  notify_flags TINYINT(1) NOT NULL DEFAULT 1,
  notify_submissions TINYINT(1) NOT NULL DEFAULT 1,
  notify_weekly_digest TINYINT(1) NOT NULL DEFAULT 0,
  default_share_student_data TINYINT(1) NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id),
  CONSTRAINT lecturer_settings_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
