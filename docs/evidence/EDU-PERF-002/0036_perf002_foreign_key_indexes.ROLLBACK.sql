-- Rollback for 0036_perf002_foreign_key_indexes.PROPOSED.sql (PROPOSAL ONLY, not applied anywhere).
-- Run in autocommit mode (no surrounding transaction). Dropping these indexes loses no data.
SET statement_timeout = 0;
SET lock_timeout = '5s';
DROP INDEX CONCURRENTLY IF EXISTS idx_group_subjects_course;
DROP INDEX CONCURRENTLY IF EXISTS idx_group_subjects_group;
DROP INDEX CONCURRENTLY IF EXISTS idx_group_subjects_instructor;
DROP INDEX CONCURRENTLY IF EXISTS idx_group_instructors_group;
DROP INDEX CONCURRENTLY IF EXISTS idx_student_course_enrolments_course;
DROP INDEX CONCURRENTLY IF EXISTS idx_tutor_subject_expertise_course;
DROP INDEX CONCURRENTLY IF EXISTS idx_live_classes_course;
DROP INDEX CONCURRENTLY IF EXISTS idx_student_course_progress_course;
DROP INDEX CONCURRENTLY IF EXISTS idx_student_module_progress_module;
DROP INDEX CONCURRENTLY IF EXISTS idx_examination_attempts_student;
DROP INDEX CONCURRENTLY IF EXISTS idx_certificates_course;
