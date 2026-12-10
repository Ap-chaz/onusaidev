-- 007: Academic Library materials, file objects, versions, saved items, entitlements, and access events.

CREATE TABLE IF NOT EXISTS file_objects (
  id CHAR(36) NOT NULL,
  storage_key VARCHAR(255) NOT NULL,
  original_filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  byte_size BIGINT UNSIGNED NOT NULL,
  sha256 CHAR(64) NOT NULL,
  scan_status ENUM('PENDING', 'CLEAN', 'INFECTED', 'FAILED') NOT NULL DEFAULT 'PENDING',
  quarantined TINYINT(1) NOT NULL DEFAULT 0,
  scan_detail VARCHAR(255) NULL,
  uploaded_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY file_objects_storage_key_key (storage_key),
  KEY file_objects_scan_status_idx (scan_status, created_at),
  CONSTRAINT file_objects_uploaded_by_fk FOREIGN KEY (uploaded_by)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS materials (
  id CHAR(36) NOT NULL,
  title VARCHAR(160) NOT NULL,
  description VARCHAR(600) NOT NULL,
  institution_id CHAR(36) NOT NULL,
  programme_id CHAR(36) NOT NULL,
  year_id CHAR(36) NOT NULL,
  semester_id CHAR(36) NOT NULL,
  unit_id CHAR(36) NOT NULL,
  category ENUM(
    'complete_unit_notes',
    'daily_lecture_notes',
    'supplementary_reading',
    'past_exams',
    'revision_materials',
    'case_studies',
    'other'
  ) NOT NULL,
  access_level ENUM('FREE', 'PREMIUM') NOT NULL DEFAULT 'FREE',
  status ENUM('DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
  lecture_date DATE NULL,
  current_version_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  download_count INT UNSIGNED NOT NULL DEFAULT 0,
  published_at DATETIME(3) NULL,
  deleted_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY materials_browse_idx (status, deleted_at, unit_id, published_at),
  KEY materials_unit_category_idx (unit_id, category),
  KEY materials_hierarchy_idx (programme_id, year_id, semester_id),
  KEY materials_current_version_idx (current_version_id),
  CONSTRAINT materials_institution_fk FOREIGN KEY (institution_id)
    REFERENCES institutions (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT materials_programme_fk FOREIGN KEY (programme_id)
    REFERENCES academic_programmes (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT materials_year_fk FOREIGN KEY (year_id)
    REFERENCES academic_years (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT materials_semester_fk FOREIGN KEY (semester_id)
    REFERENCES semesters (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT materials_unit_fk FOREIGN KEY (unit_id)
    REFERENCES units (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT materials_created_by_fk FOREIGN KEY (created_by)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS material_versions (
  id CHAR(36) NOT NULL,
  material_id CHAR(36) NOT NULL,
  file_object_id CHAR(36) NOT NULL,
  version_number INT UNSIGNED NOT NULL,
  uploaded_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY material_versions_material_version_key (material_id, version_number),
  KEY material_versions_file_idx (file_object_id),
  CONSTRAINT material_versions_material_fk FOREIGN KEY (material_id)
    REFERENCES materials (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT material_versions_file_fk FOREIGN KEY (file_object_id)
    REFERENCES file_objects (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT material_versions_uploaded_by_fk FOREIGN KEY (uploaded_by)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS saved_materials (
  user_id CHAR(36) NOT NULL,
  material_id CHAR(36) NOT NULL,
  saved_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, material_id),
  KEY saved_materials_user_saved_idx (user_id, saved_at),
  CONSTRAINT saved_materials_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT saved_materials_material_fk FOREIGN KEY (material_id)
    REFERENCES materials (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS entitlements (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  scope ENUM('ALL_PREMIUM', 'PROGRAMME', 'MATERIAL') NOT NULL DEFAULT 'ALL_PREMIUM',
  target_id CHAR(36) NULL,
  source ENUM('SUBSCRIPTION', 'PURCHASE', 'ADMIN_GRANT') NOT NULL DEFAULT 'ADMIN_GRANT',
  status ENUM('ACTIVE', 'REVOKED', 'EXPIRED') NOT NULL DEFAULT 'ACTIVE',
  starts_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at DATETIME(3) NULL,
  revoked_at DATETIME(3) NULL,
  granted_by CHAR(36) NULL,
  note VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY entitlements_lookup_idx (user_id, status, scope, expires_at),
  CONSTRAINT entitlements_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT entitlements_granted_by_fk FOREIGN KEY (granted_by)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS material_access_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  material_id CHAR(36) NOT NULL,
  user_id CHAR(36) NULL,
  action ENUM('PREVIEW', 'DOWNLOAD', 'DENIED') NOT NULL,
  outcome ENUM('ALLOWED', 'DENIED') NOT NULL,
  reason VARCHAR(120) NULL,
  ip_address VARCHAR(64) NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY material_access_events_material_idx (material_id, created_at),
  KEY material_access_events_user_idx (user_id, created_at),
  CONSTRAINT material_access_events_material_fk FOREIGN KEY (material_id)
    REFERENCES materials (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT material_access_events_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
