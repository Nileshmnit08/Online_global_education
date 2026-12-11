-- EDU-033: Assignments, Homework & Student Submission Management
-- Migration: 0026_edu033_assignments_submissions.sql
-- Depends on: 0001_initial_schema.sql, 0024_edu031_learning_content_catalogue.sql, 0025_edu032_learning_delivery_progress.sql

-- 1. Assignments (compatible with 0001_initial_schema.sql)
CREATE TABLE IF NOT EXISTS assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  lesson_id UUID REFERENCES course_lessons(id) ON DELETE SET NULL,
  institution_id UUID,
  title VARCHAR(255) NOT NULL,
  due_at TIMESTAMPTZ,
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE assignments
  ADD COLUMN IF NOT EXISTS course_version_id UUID REFERENCES course_versions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS module_id UUID REFERENCES course_modules(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS instructions TEXT,
  ADD COLUMN IF NOT EXISTS assignment_type VARCHAR(64) NOT NULL DEFAULT 'WRITTEN_HOMEWORK',
  ADD COLUMN IF NOT EXISTS maximum_marks NUMERIC(7,2) NOT NULL DEFAULT 100.00,
  ADD COLUMN IF NOT EXISTS passing_marks NUMERIC(7,2),
  ADD COLUMN IF NOT EXISTS start_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS allow_late_submission BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS late_submission_policy VARCHAR(64) NOT NULL DEFAULT 'BLOCK',
  ADD COLUMN IF NOT EXISTS allow_resubmission BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS maximum_attempts INT NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_assignments_course_status
  ON assignments (course_id, status);
CREATE INDEX IF NOT EXISTS idx_assignments_creator
  ON assignments (created_by, status);

-- 2. Assignment Targets
CREATE TABLE IF NOT EXISTS assignment_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  target_type VARCHAR(32) NOT NULL,
  target_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_assignment_target UNIQUE (assignment_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_assignment_targets_lookup
  ON assignment_targets (target_type, target_id);

-- 3. Assignment Reference Resources
CREATE TABLE IF NOT EXISTS assignment_resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  resource_id UUID NOT NULL REFERENCES learning_resources(id) ON DELETE CASCADE,
  display_title VARCHAR(255),
  sequence_number INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_assignment_resource UNIQUE (assignment_id, resource_id)
);

-- 4. Assignment Submissions (compatible with 0001_initial_schema.sql)
CREATE TABLE IF NOT EXISTS assignment_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  submitted_at TIMESTAMPTZ,
  status VARCHAR(32) NOT NULL DEFAULT 'IN_PROGRESS',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE assignment_submissions
  ALTER COLUMN submitted_at DROP NOT NULL;

ALTER TABLE assignment_submissions
  DROP CONSTRAINT IF EXISTS assignment_submissions_assignment_id_student_id_key;

ALTER TABLE assignment_submissions
  ADD COLUMN IF NOT EXISTS attempt_number INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS written_answer TEXT,
  ADD COLUMN IF NOT EXISTS submission_comments TEXT,
  ADD COLUMN IF NOT EXISTS submission_status VARCHAR(32) NOT NULL DEFAULT 'IN_PROGRESS',
  ADD COLUMN IF NOT EXISTS is_late BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_assignment_submission_attempt
  ON assignment_submissions (assignment_id, student_id, attempt_number);

CREATE INDEX IF NOT EXISTS idx_assignment_submissions_student
  ON assignment_submissions (student_id, submission_status);

-- 5. Assignment Submission Files
CREATE TABLE IF NOT EXISTS assignment_submission_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES assignment_submissions(id) ON DELETE CASCADE,
  resource_id UUID NOT NULL REFERENCES learning_resources(id) ON DELETE CASCADE,
  file_category VARCHAR(32) NOT NULL,
  display_name VARCHAR(255) NOT NULL,
  sequence_number INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_submission_file_resource UNIQUE (submission_id, resource_id)
);

-- 6. Assignment Evaluations (compatible with 0001_initial_schema.sql)
CREATE TABLE IF NOT EXISTS assignment_evaluations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES assignment_submissions(id) ON DELETE CASCADE,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE assignment_evaluations
  ADD COLUMN IF NOT EXISTS evaluator_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS marks_obtained NUMERIC(7,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS maximum_marks NUMERIC(7,2) NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS feedback TEXT,
  ADD COLUMN IF NOT EXISTS private_notes TEXT,
  ADD COLUMN IF NOT EXISTS evaluation_status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_assignment_evaluations_submission
  ON assignment_evaluations (submission_id, evaluation_status);

-- 7. Assignment Revision Requests
CREATE TABLE IF NOT EXISTS assignment_revision_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES assignment_submissions(id) ON DELETE CASCADE,
  evaluator_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  revision_instructions TEXT NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  status VARCHAR(32) NOT NULL DEFAULT 'OPEN'
);

-- 8. Assignment Audit Logs
CREATE TABLE IF NOT EXISTS assignment_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  actor_user_id UUID NOT NULL,
  action VARCHAR(64) NOT NULL,
  previous_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  new_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assignment_audit_logs_assignment
  ON assignment_audit_logs (assignment_id, created_at DESC);
