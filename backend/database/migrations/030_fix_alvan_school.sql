-- 030: Set Alvan Peter's school to JKUAT Karen Campus (users & connect_profiles).

UPDATE users
SET institution = 'JKUAT Karen Campus'
WHERE LOWER(full_name) LIKE '%alvan peter%'
   OR LOWER(email) LIKE '%alvan%';

UPDATE users u
JOIN institutions i ON LOWER(i.name) LIKE '%jkuat%'
SET u.institution_id = i.id
WHERE LOWER(u.full_name) LIKE '%alvan peter%'
   OR LOWER(u.email) LIKE '%alvan%';

UPDATE connect_profiles cp
JOIN users u ON u.id = cp.user_id
JOIN institutions i ON LOWER(i.name) LIKE '%jkuat%'
SET cp.institution_id = i.id
WHERE LOWER(u.full_name) LIKE '%alvan peter%'
   OR LOWER(u.email) LIKE '%alvan%';
