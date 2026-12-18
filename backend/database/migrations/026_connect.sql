-- 026: Onus Connect — verified law-student community.
-- Profiles (campus-email verified), unit/campus/region rooms, posts, reactions, blocks, reports,
-- Case of the Week challenges, peer IRAC review, per-unit reputation, and cross-campus moot
-- matchmaking. Reference data (Kenyan law schools, campus email domains, starter rooms) is
-- inserted idempotently so production has it without a separate seed run.
-- Privacy: no direct-message tables exist by design. Real names are never stored here.

ALTER TABLE institutions
  ADD COLUMN region VARCHAR(64) NULL AFTER country;

CREATE TABLE IF NOT EXISTS institution_domains (
  domain VARCHAR(120) NOT NULL,
  institution_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (domain),
  KEY institution_domains_inst_idx (institution_id),
  CONSTRAINT institution_domains_inst_fk FOREIGN KEY (institution_id)
    REFERENCES institutions (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_profiles (
  user_id CHAR(36) NOT NULL,
  handle VARCHAR(40) NOT NULL,
  institution_id CHAR(36) NULL,
  study_level VARCHAR(20) NULL,
  region VARCHAR(64) NULL,
  bio VARCHAR(300) NOT NULL DEFAULT '',
  verified_at DATETIME(3) NULL,
  is_moderator TINYINT(1) NOT NULL DEFAULT 0,
  show_real_name TINYINT(1) NOT NULL DEFAULT 0,
  recruiter_opt_in TINYINT(1) NOT NULL DEFAULT 0,
  is_under_18 TINYINT(1) NOT NULL DEFAULT 0,
  profile_public TINYINT(1) NOT NULL DEFAULT 1,
  deleted_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id),
  UNIQUE KEY connect_profiles_handle_key (handle),
  KEY connect_profiles_inst_idx (institution_id),
  KEY connect_profiles_board_idx (verified_at, is_under_18, profile_public, deleted_at),
  CONSTRAINT connect_profiles_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT connect_profiles_inst_fk FOREIGN KEY (institution_id)
    REFERENCES institutions (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_rooms (
  id CHAR(36) NOT NULL,
  slug VARCHAR(80) NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(300) NOT NULL DEFAULT '',
  room_type VARCHAR(16) NOT NULL,
  unit_id VARCHAR(64) NULL,
  institution_id CHAR(36) NULL,
  region VARCHAR(64) NULL,
  is_archived TINYINT(1) NOT NULL DEFAULT 0,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY connect_rooms_slug_key (slug),
  KEY connect_rooms_type_idx (room_type, is_archived),
  CONSTRAINT connect_rooms_inst_fk FOREIGN KEY (institution_id)
    REFERENCES institutions (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT connect_rooms_creator_fk FOREIGN KEY (created_by)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_room_members (
  room_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  joined_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (room_id, user_id),
  KEY connect_room_members_user_idx (user_id),
  CONSTRAINT connect_room_members_room_fk FOREIGN KEY (room_id)
    REFERENCES connect_rooms (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT connect_room_members_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_posts (
  id CHAR(36) NOT NULL,
  room_id CHAR(36) NOT NULL,
  author_id CHAR(36) NULL,
  parent_post_id CHAR(36) NULL,
  kind VARCHAR(16) NOT NULL,
  title VARCHAR(180) NULL,
  body TEXT NOT NULL,
  source_id VARCHAR(64) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY connect_posts_room_idx (room_id, status, created_at),
  KEY connect_posts_author_idx (author_id, created_at),
  KEY connect_posts_parent_idx (parent_post_id),
  CONSTRAINT connect_posts_room_fk FOREIGN KEY (room_id)
    REFERENCES connect_rooms (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT connect_posts_author_fk FOREIGN KEY (author_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT connect_posts_parent_fk FOREIGN KEY (parent_post_id)
    REFERENCES connect_posts (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_post_reactions (
  post_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  reaction VARCHAR(16) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (post_id, user_id, reaction),
  KEY connect_post_reactions_user_idx (user_id),
  CONSTRAINT connect_post_reactions_post_fk FOREIGN KEY (post_id)
    REFERENCES connect_posts (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT connect_post_reactions_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_blocks (
  blocker_id CHAR(36) NOT NULL,
  blocked_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (blocker_id, blocked_id),
  KEY connect_blocks_blocked_idx (blocked_id),
  CONSTRAINT connect_blocks_blocker_fk FOREIGN KEY (blocker_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT connect_blocks_blocked_fk FOREIGN KEY (blocked_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_reports (
  id CHAR(36) NOT NULL,
  target_type VARCHAR(20) NOT NULL,
  target_id VARCHAR(64) NOT NULL,
  target_user_id CHAR(36) NULL,
  reporter_id CHAR(36) NULL,
  reason VARCHAR(40) NOT NULL,
  notes VARCHAR(500) NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  reviewer_id CHAR(36) NULL,
  reviewer_note VARCHAR(500) NULL,
  action_taken VARCHAR(40) NULL,
  resolved_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY connect_reports_status_idx (status, created_at),
  KEY connect_reports_reporter_idx (reporter_id),
  CONSTRAINT connect_reports_reporter_fk FOREIGN KEY (reporter_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT connect_reports_target_user_fk FOREIGN KEY (target_user_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT connect_reports_reviewer_fk FOREIGN KEY (reviewer_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_challenges (
  id CHAR(36) NOT NULL,
  brief_id VARCHAR(64) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  title VARCHAR(200) NOT NULL,
  prompt TEXT NOT NULL,
  starts_at DATETIME(3) NOT NULL,
  ends_at DATETIME(3) NOT NULL,
  cancelled TINYINT(1) NOT NULL DEFAULT 0,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY connect_challenges_window_idx (starts_at, ends_at),
  CONSTRAINT connect_challenges_brief_fk FOREIGN KEY (brief_id)
    REFERENCES case_briefs (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT connect_challenges_creator_fk FOREIGN KEY (created_by)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_challenge_entries (
  id CHAR(36) NOT NULL,
  challenge_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  answer_text TEXT NOT NULL,
  irac_score SMALLINT UNSIGNED NOT NULL,
  irac_out_of SMALLINT UNSIGNED NOT NULL,
  irac_band VARCHAR(64) NOT NULL,
  irac_review_json JSON NOT NULL,
  is_featured TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY connect_challenge_entries_uniq (challenge_id, user_id),
  KEY connect_challenge_entries_user_idx (user_id),
  CONSTRAINT connect_challenge_entries_challenge_fk FOREIGN KEY (challenge_id)
    REFERENCES connect_challenges (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT connect_challenge_entries_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_challenge_votes (
  entry_id CHAR(36) NOT NULL,
  voter_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (entry_id, voter_id),
  KEY connect_challenge_votes_voter_idx (voter_id),
  CONSTRAINT connect_challenge_votes_entry_fk FOREIGN KEY (entry_id)
    REFERENCES connect_challenge_entries (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT connect_challenge_votes_voter_fk FOREIGN KEY (voter_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_peer_reviews (
  id CHAR(36) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  paper_id VARCHAR(64) NULL,
  question_text TEXT NOT NULL,
  author_id CHAR(36) NOT NULL,
  answer_text TEXT NOT NULL,
  reviewer_id CHAR(36) NULL,
  claimed_at DATETIME(3) NULL,
  peer_feedback TEXT NULL,
  peer_score SMALLINT UNSIGNED NULL,
  ai_review_json JSON NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'open',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  reviewed_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY connect_peer_reviews_queue_idx (status, unit_id, created_at),
  KEY connect_peer_reviews_author_idx (author_id),
  KEY connect_peer_reviews_reviewer_idx (reviewer_id),
  CONSTRAINT connect_peer_reviews_author_fk FOREIGN KEY (author_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT connect_peer_reviews_reviewer_fk FOREIGN KEY (reviewer_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_reputation_events (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  source_type VARCHAR(24) NOT NULL,
  source_ref_id VARCHAR(80) NOT NULL,
  points SMALLINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY connect_reputation_events_uniq (user_id, source_type, source_ref_id),
  KEY connect_reputation_events_unit_idx (user_id, unit_id),
  CONSTRAINT connect_reputation_events_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_moot_matches (
  id CHAR(36) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  group_id CHAR(36) NOT NULL,
  moot_id CHAR(36) NOT NULL,
  appellant_id CHAR(36) NULL,
  respondent_id CHAR(36) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  completed_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY connect_moot_matches_group_key (group_id),
  KEY connect_moot_matches_appellant_idx (appellant_id),
  KEY connect_moot_matches_respondent_idx (respondent_id),
  CONSTRAINT connect_moot_matches_group_fk FOREIGN KEY (group_id)
    REFERENCES study_groups (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT connect_moot_matches_moot_fk FOREIGN KEY (moot_id)
    REFERENCES study_group_moots (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT connect_moot_matches_appellant_fk FOREIGN KEY (appellant_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT connect_moot_matches_respondent_fk FOREIGN KEY (respondent_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS connect_moot_queue (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  institution_id CHAR(36) NULL,
  unit_id VARCHAR(64) NOT NULL,
  preferred_side VARCHAR(16) NOT NULL DEFAULT 'any',
  status VARCHAR(16) NOT NULL DEFAULT 'waiting',
  match_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY connect_moot_queue_user_key (user_id),
  KEY connect_moot_queue_lookup_idx (status, unit_id, created_at),
  CONSTRAINT connect_moot_queue_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---- Reference data: Kenyan law schools and campus email domains -------------------------

INSERT IGNORE INTO institutions (id, name, slug, country, region) VALUES
  (UUID(), 'University of Nairobi', 'uon', 'Kenya', 'Nairobi'),
  (UUID(), 'Strathmore University', 'strathmore', 'Kenya', 'Nairobi'),
  (UUID(), 'Kenyatta University', 'ku', 'Kenya', 'Nairobi'),
  (UUID(), 'Moi University', 'moi', 'Kenya', 'Rift Valley'),
  (UUID(), 'Kabarak University', 'kabarak', 'Kenya', 'Rift Valley'),
  (UUID(), 'Egerton University', 'egerton', 'Kenya', 'Rift Valley'),
  (UUID(), 'Riara University', 'riara', 'Kenya', 'Nairobi'),
  (UUID(), 'Catholic University of Eastern Africa', 'cuea', 'Kenya', 'Nairobi'),
  (UUID(), 'Mount Kenya University', 'mku', 'Kenya', 'Central'),
  (UUID(), 'Africa Nazarene University', 'anu', 'Kenya', 'Nairobi'),
  (UUID(), 'Kisii University', 'kisii', 'Kenya', 'Nyanza'),
  (UUID(), 'Kenya School of Law', 'ksl', 'Kenya', 'Nairobi');

UPDATE institutions SET region = 'Nairobi' WHERE slug = 'jkuat-karen-campus' AND region IS NULL;

INSERT IGNORE INTO institution_domains (domain, institution_id)
SELECT d.domain, i.id
FROM (
  SELECT 'uonbi.ac.ke' AS domain, 'uon' AS slug
  UNION ALL SELECT 'students.uonbi.ac.ke', 'uon'
  UNION ALL SELECT 'strathmore.edu', 'strathmore'
  UNION ALL SELECT 'ku.ac.ke', 'ku'
  UNION ALL SELECT 'students.ku.ac.ke', 'ku'
  UNION ALL SELECT 'mu.ac.ke', 'moi'
  UNION ALL SELECT 'kabarak.ac.ke', 'kabarak'
  UNION ALL SELECT 'egerton.ac.ke', 'egerton'
  UNION ALL SELECT 'riarauniversity.ac.ke', 'riara'
  UNION ALL SELECT 'cuea.edu', 'cuea'
  UNION ALL SELECT 'mku.ac.ke', 'mku'
  UNION ALL SELECT 'mylife.mku.ac.ke', 'mku'
  UNION ALL SELECT 'anu.ac.ke', 'anu'
  UNION ALL SELECT 'kisiiuniversity.ac.ke', 'kisii'
  UNION ALL SELECT 'ksl.ac.ke', 'ksl'
  UNION ALL SELECT 'jkuat.ac.ke', 'jkuat-karen-campus'
  UNION ALL SELECT 'students.jkuat.ac.ke', 'jkuat-karen-campus'
) AS d
JOIN institutions i ON i.slug = d.slug;

-- ---- Starter rooms: one per study unit, one per seeded campus, one per region ------------

INSERT IGNORE INTO connect_rooms (id, slug, name, description, room_type, unit_id)
SELECT UUID(), CONCAT('unit-', u.id), u.name,
       CONCAT('Cross-campus discussion for ', u.name, '.'), 'unit', u.id
FROM study_units u;

INSERT IGNORE INTO connect_rooms (id, slug, name, description, room_type, institution_id)
SELECT UUID(), CONCAT('campus-', i.slug), i.name,
       CONCAT('Students verified at ', i.name, '.'), 'campus', i.id
FROM institutions i
WHERE i.slug IN ('uon','strathmore','ku','moi','kabarak','egerton','riara','cuea','mku','anu','kisii','ksl','jkuat-karen-campus');

INSERT IGNORE INTO connect_rooms (id, slug, name, description, room_type, region) VALUES
  (UUID(), 'region-nairobi', 'Nairobi', 'Law students across Nairobi campuses.', 'region', 'Nairobi'),
  (UUID(), 'region-rift-valley', 'Rift Valley', 'Law students across Rift Valley campuses.', 'region', 'Rift Valley'),
  (UUID(), 'region-central', 'Central', 'Law students across Central Kenya campuses.', 'region', 'Central'),
  (UUID(), 'region-nyanza', 'Nyanza', 'Law students across Nyanza campuses.', 'region', 'Nyanza'),
  (UUID(), 'region-coast', 'Coast', 'Law students across Coast campuses.', 'region', 'Coast'),
  (UUID(), 'region-western', 'Western', 'Law students across Western campuses.', 'region', 'Western');
