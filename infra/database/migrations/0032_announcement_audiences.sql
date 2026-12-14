-- EDU-WEB-023: allow announcements addressed to all tutors or to everyone.
-- Widens one CHECK constraint; no data changes.
BEGIN;

ALTER TABLE announcements DROP CONSTRAINT IF EXISTS announcements_target_type_check;
ALTER TABLE announcements ADD CONSTRAINT announcements_target_type_check
    CHECK (target_type IN ('ALL_STUDENTS', 'ALL_TUTORS', 'ALL_USERS', 'INSTITUTION', 'COURSE', 'ACADEMIC_GROUP', 'ACADEMIC_CONTEXT'));

COMMIT;
