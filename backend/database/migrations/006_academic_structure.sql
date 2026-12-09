-- 006: academic hierarchy under an institution.
-- institution → programme → academic year → semester → unit

CREATE TABLE IF NOT EXISTS academic_programmes (
  id CHAR(36) NOT NULL,
  institution_id CHAR(36) NOT NULL,
  name VARCHAR(160) NOT NULL,
  slug VARCHAR(120) NOT NULL,
  award_level VARCHAR(40) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY academic_programmes_institution_slug_key (institution_id, slug),
  KEY academic_programmes_institution_idx (institution_id),
  CONSTRAINT academic_programmes_institution_fk FOREIGN KEY (institution_id)
    REFERENCES institutions (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS academic_years (
  id CHAR(36) NOT NULL,
  programme_id CHAR(36) NOT NULL,
  year_number TINYINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY academic_years_programme_number_key (programme_id, year_number),
  CONSTRAINT academic_years_programme_fk FOREIGN KEY (programme_id)
    REFERENCES academic_programmes (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS semesters (
  id CHAR(36) NOT NULL,
  year_id CHAR(36) NOT NULL,
  semester_number TINYINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY semesters_year_number_key (year_id, semester_number),
  CONSTRAINT semesters_year_fk FOREIGN KEY (year_id)
    REFERENCES academic_years (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS units (
  id CHAR(36) NOT NULL,
  semester_id CHAR(36) NOT NULL,
  code VARCHAR(40) NOT NULL,
  title VARCHAR(200) NOT NULL,
  description VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY units_semester_code_key (semester_id, code),
  KEY units_code_idx (code),
  CONSTRAINT units_semester_fk FOREIGN KEY (semester_id)
    REFERENCES semesters (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
