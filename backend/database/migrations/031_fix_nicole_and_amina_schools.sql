-- 031: Assign Nicole Adoda to University of Nairobi and Amina to JKUAT Karen Campus.

-- Nicole Adoda -> University of Nairobi
UPDATE users
SET institution = 'University of Nairobi'
WHERE LOWER(full_name) LIKE '%nicole%adoda%'
   OR LOWER(email) LIKE '%nicole%adoda%';

UPDATE users u
JOIN institutions i ON LOWER(i.name) LIKE '%university of nairobi%' OR LOWER(i.slug) = 'uon'
SET u.institution_id = i.id
WHERE LOWER(u.full_name) LIKE '%nicole%adoda%'
   OR LOWER(u.email) LIKE '%nicole%adoda%';

UPDATE connect_profiles cp
JOIN users u ON u.id = cp.user_id
JOIN institutions i ON LOWER(i.name) LIKE '%university of nairobi%' OR LOWER(i.slug) = 'uon'
SET cp.institution_id = i.id
WHERE LOWER(u.full_name) LIKE '%nicole%adoda%'
   OR LOWER(u.email) LIKE '%nicole%adoda%';

-- Amina -> JKUAT Karen Campus
UPDATE users
SET institution = 'JKUAT Karen Campus'
WHERE LOWER(full_name) LIKE '%amina%'
   OR LOWER(email) LIKE '%amina%';

UPDATE users u
JOIN institutions i ON LOWER(i.name) LIKE '%jkuat%'
SET u.institution_id = i.id
WHERE LOWER(u.full_name) LIKE '%amina%'
   OR LOWER(u.email) LIKE '%amina%';

UPDATE connect_profiles cp
JOIN users u ON u.id = cp.user_id
JOIN institutions i ON LOWER(i.name) LIKE '%jkuat%'
SET cp.institution_id = i.id
WHERE LOWER(u.full_name) LIKE '%amina%'
   OR LOWER(u.email) LIKE '%amina%';
