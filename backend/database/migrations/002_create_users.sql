-- 002: users and their identity fields.

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) NOT NULL,
  email VARCHAR(191) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'STUDENT',
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  email_verified_at DATETIME(3) NULL,
  institution_id CHAR(36) NULL,
  study_level VARCHAR(20) NULL,
  language VARCHAR(5) NOT NULL DEFAULT 'EN',
  low_data_mode TINYINT(1) NOT NULL DEFAULT 0,
  subscription_tier VARCHAR(30) NOT NULL DEFAULT 'FREE',
  last_login_at DATETIME(3) NULL,
  password_changed_at DATETIME(3) NULL,
  failed_login_count INT NOT NULL DEFAULT 0,
  locked_until DATETIME(3) NULL,
  mfa_enabled TINYINT(1) NOT NULL DEFAULT 0,
  mfa_secret VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY users_email_key (email),
  KEY users_institution_idx (institution_id),
  KEY users_role_status_idx (role, status),
  CONSTRAINT users_institution_fk FOREIGN KEY (institution_id)
    REFERENCES institutions (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
