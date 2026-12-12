# Migration 0029: Schema Reconciliation Review

**Date:** 2026-12-11
**Migration:** [0029_prisma_schema_reconciliation.sql](../../infra/database/migrations/0029_prisma_schema_reconciliation.sql)
**Validation:** [0029_validation.sql](../../infra/database/tests/0029_validation.sql)

## 1. Status: already applied to Supabase

The migration was drafted for review only. A read-only check shortly afterwards found it **already applied** to the Supabase database:

- All of its columns, triggers, constraint and unique indexes are present.
- The three new functions were created by one transaction.
- It was applied outside the drafting session, whose database access was read-only. Supabase keeps no migration history here and commit timestamps are off, so the database does not show who ran it or exactly when (between 11:22 and 11:26 UTC).
- The affected tables had no rows (the preflight requires this).

**Action for the owner:** confirm who ran it. If nobody on the team did, treat it as an unexplained write to the database: change the database password and review who has access.

## 2. Operations

### 0. Preflight and transaction
`lock_timeout = 5s`, and a block that aborts if any of 22 affected tables has rows. Everything runs in one transaction.

### A. Missing Prisma columns (28)

14 are **renames** of a column that already held the same thing. A new column beside the old one would have left the old `NOT NULL` column blocking inserts. 14 are **new** columns.

| Table | Renamed | Added | Type changes (widening) |
|---|---|---|---|
| `education_levels` | `sort_order` → `sequence_order` | | |
| `course_lessons` | `estimated_duration_minutes` → `duration_minutes` | `lesson_type` (required, no default), `is_preview` false, `is_mandatory` true, `learning_objectives` `[]` | `title` 200→255, `status` 24→32 |
| `lesson_content_blocks` | `content_json` → `content_payload` | | `title` 200→255 |
| `learning_resources` | `resource_name` → `title`, `checksum` → `checksum_sha256`, `malware_scan_status` → `scan_status`, `resource_status` → `status` | `external_url`, `duration_seconds`, `access_level` `ENROLLED` | `title` 200→255, `scan_status` and `status` 24→32 |
| `lesson_resource_links` | `sequence_number` → `display_order` | `is_downloadable` false | |
| `content_publication_reviews` | `review_status` → `decision`, `reviewer_comments` → `review_notes` | `course_version_id` | `decision` 24→32 |
| `content_access_rules` | `content_id` → `course_id` | `course_version_id`, `requires_enrolment` true, `allow_preview_lessons` true, `allow_downloads` false. `content_type` gets default `COURSE` | |
| `content_audit_logs` | `action` → `action_type`, `content_type` → `entity_type`, `content_id` → `entity_id` | `details` `{}` | `action_type` 48→64 |

`content_audit_logs.previous_data` and `new_data` are kept; Prisma does not use them.

### B. Required database-only columns (16)

| Column | Treatment |
|---|---|
| `content_access_rules.content_id`, `content_audit_logs.content_type`, `content_id`, `action`, `learning_resources.resource_name` (5) | Renamed to the Prisma column (section A) |
| `content_access_rules.content_type` (1) | Default `COURSE` |
| `lesson_resource_links.display_title` (1) | Trigger copies the resource title; stays required |
| `question_options.option_label` (1) | Trigger uses `sequence_number`; stays required |
| `learning_resources.original_file_name` (1) | Trigger derives it from `storage_key`; still required for uploaded files (C2) |
| `assignments.tutor_id`, `assignment_evaluations.evaluator_user_id`, `score`, `question_options.question_version_id`, `examination_results.total_score`, `passed` (6) | Made nullable; the replacement column is required (C1) |
| `education_systems.vertical_id` (1) | **Unchanged, unresolved** (section 5) |

### C. Constraint relaxations (need explicit sign-off)

- **C1, superseded columns:** the six listed above. Replacements: `created_by`, `evaluator_id`, `marks_obtained`, `question_id`, `marks_obtained`, `pass_status`. The old foreign keys remain.
- **C2, link resources:** `storage_key`, `mime_type`, `file_size_bytes` and `original_file_name` become nullable, replaced by a check requiring either `external_url` or all four.
- **C3, optional in the application:** `lesson_content_blocks.title` and `question_banks.subject_id`. Prisma marks both optional and the services send `NULL`. This is a real weakening; reverse it if either should be mandatory, and change the code instead.

### D. Tightening
23 columns become `NOT NULL` to match required Prisma fields, and 5 unique indexes declared in Prisma are created.

## 3. Nullability differences (30)

| Classification | Count | Columns |
|---|---|---|
| SQL migration: tighten | 23 | Section D |
| SQL migration: relax | 5 | `lesson_content_blocks.title`, `learning_resources.storage_key`, `mime_type`, `file_size_bytes`, `question_banks.subject_id` |
| Safe to retain | 2 | `course_lessons.created_by` (its foreign key is `ON DELETE SET NULL`; alternatively make the Prisma field optional), `course_modules.sequence_number` (has a default; only an explicit `NULL` would fail) |

## 4. Before and after

| Measure | Before | After (live) |
|---|---|---|
| Public tables | 257 | 257 |
| Columns | 2390 | 2404 (14 added, 14 renamed) |
| Missing Prisma columns | 28 | 0 |
| Models readable by Prisma | 152 / 160 | 160 / 160 |
| Required columns unknown to Prisma | 16 | 3 (two filled by triggers, plus `vertical_id`) |
| Nullability differences | 30 | 2 (both retained) |

## 5. Unresolved

1. **Enum names (Prisma change, not SQL).** Confirmed failing on live: filtering by `Role.scopeType` or `VerificationDeliveryLog.channel` gives `type "public.RoleScopeType" does not exist`. Values already match, so no value `@map` is needed. Add one line to each enum in `schema.prisma`, then run `npx prisma generate`:

   | Prisma enum | Add inside the enum |
   |---|---|
   | `RoleScopeType` | `@@map("role_scope_type_enum")` |
   | `VerificationType` | `@@map("verification_type_enum")` |
   | `VerificationChannel` | `@@map("verification_channel_enum")` |
   | `DeliveryStatus` | `@@map("delivery_status_enum")` |
   | `RecoveryMethod` | `@@map("recovery_method_enum")` |

2. **`education_systems.vertical_id`.** Creating an education system fails. There is no vertical to default to and the application has no such concept. Decide: add it to Prisma and the code, or make it nullable.

3. **`CHECK` lists reject values the services write.** For example, resource uploads send status `ACTIVE`, and review submissions send `PENDING`.

4. **Foreign keys point at legacy tables.** `student_id` on submissions, exam attempts and results references `students`, but services pass the user ID. `assignments.lesson_id` references `lessons`, not `course_lessons`. Tutor qualifications reference `tutors`, not `tutor_profiles` (experience and reviews have the same foreign key; their writes were not tested).

5. **Other differences not reviewed:** column lengths, index names and foreign key rules that Prisma's diff reports elsewhere. Only the `CHECK` constraints and foreign keys on the tested paths were compared with the code. Never run `prisma db push` or apply a Prisma-generated diff: it would drop tables and columns.

### Proposed 0030 for items 3 and 4 (not applied, needs approval)

Rehearsed on an in-memory copy. It replaces constraints; review each value list first.

```sql
BEGIN;
ALTER TABLE assignment_submissions DROP CONSTRAINT assignment_submissions_student_id_fkey,
    ADD CONSTRAINT assignment_submissions_student_id_fkey FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE examination_attempts DROP CONSTRAINT examination_attempts_student_id_fkey,
    ADD CONSTRAINT examination_attempts_student_id_fkey FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE examination_results DROP CONSTRAINT examination_results_student_id_fkey,
    ADD CONSTRAINT examination_results_student_id_fkey FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE assignments DROP CONSTRAINT assignments_lesson_id_fkey,
    ADD CONSTRAINT assignments_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES course_lessons(id) ON DELETE SET NULL;
ALTER TABLE tutor_qualifications DROP CONSTRAINT tutor_qualifications_tutor_id_fkey,
    ADD CONSTRAINT tutor_qualifications_tutor_id_fkey FOREIGN KEY (tutor_id) REFERENCES tutor_profiles(id) ON DELETE CASCADE;
ALTER TABLE tutor_experience DROP CONSTRAINT tutor_experience_tutor_id_fkey,
    ADD CONSTRAINT tutor_experience_tutor_id_fkey FOREIGN KEY (tutor_id) REFERENCES tutor_profiles(id) ON DELETE CASCADE;
ALTER TABLE tutor_reviews DROP CONSTRAINT tutor_reviews_tutor_id_fkey,
    ADD CONSTRAINT tutor_reviews_tutor_id_fkey FOREIGN KEY (tutor_id) REFERENCES tutor_profiles(id) ON DELETE CASCADE;

ALTER TABLE lesson_content_blocks DROP CONSTRAINT lesson_content_blocks_block_type_check,
    ADD CONSTRAINT lesson_content_blocks_block_type_check CHECK (block_type IN (
        'TEXT','VIDEO','AUDIO','PDF','DOCUMENT','PRESENTATION','IMAGE','EXTERNAL_LINK','DOWNLOADABLE','INTERACTIVE',
        'RICH_TEXT','CODE','FORMULA','LINK','CALLOUT','ACTIVITY_REFERENCE'));
ALTER TABLE learning_resources DROP CONSTRAINT learning_resources_resource_status_check,
    ADD CONSTRAINT learning_resources_resource_status_check CHECK (status IN ('DRAFT','READY','ARCHIVED','ACTIVE'));
ALTER TABLE content_publication_reviews DROP CONSTRAINT content_publication_reviews_review_status_check,
    ADD CONSTRAINT content_publication_reviews_review_status_check CHECK (decision IN (
        'IN_REVIEW','APPROVED','REJECTED','PENDING','CHANGES_REQUESTED'));
ALTER TABLE content_access_rules DROP CONSTRAINT content_access_rules_access_type_check,
    ADD CONSTRAINT content_access_rules_access_type_check CHECK (access_type IN (
        'PUBLIC_PREVIEW','ENROLLED_ONLY','INSTITUTION_ONLY','PUBLIC','ENROLLED','INSTITUTION','SUBSCRIPTION','PRIVATE'));
COMMIT;
```

## 6. Rollback

Rolling back returns the application to the state where 8 models could not be read, so fixing forward is usually better. Take a backup first. The script below keeps the added columns (no `DROP COLUMN`) and the wider types. Re-adding `NOT NULL` fails if rows created since then hold `NULL`.

<!-- rollback:start -->
```sql
BEGIN;
DROP TRIGGER trg_lesson_resource_links_title ON lesson_resource_links;
DROP TRIGGER trg_learning_resources_file_name ON learning_resources;
DROP TRIGGER trg_question_options_label ON question_options;
DROP FUNCTION set_lesson_resource_link_title();
DROP FUNCTION set_learning_resource_file_name();
DROP FUNCTION set_question_option_label();

DROP INDEX course_lessons_module_id_sequence_number_key, lesson_content_blocks_lesson_id_sequence_number_key,
    courses_course_code_key, notifications_idempotency_key_key, tutor_reviews_entitlement_id_key;

ALTER TABLE learning_resources DROP CONSTRAINT learning_resources_file_or_url_check,
    ALTER COLUMN storage_key SET NOT NULL, ALTER COLUMN mime_type SET NOT NULL,
    ALTER COLUMN file_size_bytes SET NOT NULL, ALTER COLUMN original_file_name SET NOT NULL;
ALTER TABLE lesson_content_blocks ALTER COLUMN title SET NOT NULL;
ALTER TABLE question_banks ALTER COLUMN subject_id SET NOT NULL, ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE assignments ALTER COLUMN tutor_id SET NOT NULL, ALTER COLUMN created_by DROP NOT NULL,
    ALTER COLUMN start_at DROP NOT NULL, ALTER COLUMN due_at DROP NOT NULL;
ALTER TABLE assignment_evaluations ALTER COLUMN evaluator_user_id SET NOT NULL, ALTER COLUMN score SET NOT NULL,
    ALTER COLUMN evaluator_id DROP NOT NULL;
ALTER TABLE question_options ALTER COLUMN question_version_id SET NOT NULL, ALTER COLUMN question_id DROP NOT NULL;
ALTER TABLE examination_results ALTER COLUMN total_score SET NOT NULL, ALTER COLUMN passed SET NOT NULL;
ALTER TABLE notifications ALTER COLUMN recipient_user_id DROP NOT NULL, ALTER COLUMN notification_type DROP NOT NULL,
    ALTER COLUMN category DROP NOT NULL, ALTER COLUMN title DROP NOT NULL, ALTER COLUMN message DROP NOT NULL,
    ALTER COLUMN source_module DROP NOT NULL;
ALTER TABLE notification_preferences ALTER COLUMN notification_category DROP NOT NULL;
ALTER TABLE tutor_qualifications ALTER COLUMN qualification_name DROP NOT NULL, ALTER COLUMN institution_name DROP NOT NULL;
ALTER TABLE tutor_experience ALTER COLUMN organisation_name DROP NOT NULL, ALTER COLUMN designation DROP NOT NULL;
ALTER TABLE questions ALTER COLUMN question_text DROP NOT NULL, ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE examinations ALTER COLUMN start_at DROP NOT NULL, ALTER COLUMN end_at DROP NOT NULL,
    ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE examination_attempts ALTER COLUMN server_deadline_at DROP NOT NULL;

ALTER TABLE course_lessons ALTER COLUMN lesson_type DROP NOT NULL;
ALTER TABLE content_access_rules ALTER COLUMN content_type DROP DEFAULT;

ALTER TABLE education_levels RENAME COLUMN sequence_order TO sort_order;
ALTER TABLE course_lessons RENAME COLUMN duration_minutes TO estimated_duration_minutes;
ALTER TABLE lesson_content_blocks RENAME COLUMN content_payload TO content_json;
ALTER TABLE learning_resources RENAME COLUMN title TO resource_name;
ALTER TABLE learning_resources RENAME COLUMN checksum_sha256 TO checksum;
ALTER TABLE learning_resources RENAME COLUMN scan_status TO malware_scan_status;
ALTER TABLE learning_resources RENAME COLUMN status TO resource_status;
ALTER TABLE lesson_resource_links RENAME COLUMN display_order TO sequence_number;
ALTER TABLE content_publication_reviews RENAME COLUMN decision TO review_status;
ALTER TABLE content_publication_reviews RENAME COLUMN review_notes TO reviewer_comments;
ALTER TABLE content_access_rules RENAME COLUMN course_id TO content_id;
ALTER TABLE content_audit_logs RENAME COLUMN action_type TO action;
ALTER TABLE content_audit_logs RENAME COLUMN entity_type TO content_type;
ALTER TABLE content_audit_logs RENAME COLUMN entity_id TO content_id;
COMMIT;
```
<!-- rollback:end -->

## 7. How this was tested

On a throwaway in-memory PostgreSQL (PGlite, not Supabase): `0001`–`0028` reproduced the 2390 live columns exactly; the preflight aborted when a table had a row; `0029` applied; a second run failed and rolled back; all 160 models read; and sample records were created through Prisma. PGlite is not the same build as Supabase's PostgreSQL 17.
