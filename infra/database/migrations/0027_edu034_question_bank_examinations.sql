-- EDU-034: Question Bank, Quizzes & Online Examination Management
-- Migration: 0027_edu034_question_bank_examinations.sql
-- Depends on: 0001_initial_schema.sql, 0024_edu031_learning_content_catalogue.sql, 0026_edu033_assignments_submissions.sql

-- 1. Question Banks (compatible with 0001_initial_schema.sql)
CREATE TABLE IF NOT EXISTS question_banks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID,
  subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
  name VARCHAR(255) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE question_banks
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ownership_type VARCHAR(32) NOT NULL DEFAULT 'TUTOR',
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_question_banks_owner
  ON question_banks (created_by, status);

-- 2. Questions (compatible with 0001_initial_schema.sql)
CREATE TABLE IF NOT EXISTS questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_bank_id UUID NOT NULL REFERENCES question_banks(id) ON DELETE CASCADE,
  learning_objective_id UUID REFERENCES learning_objectives(id) ON DELETE SET NULL,
  question_type VARCHAR(32) NOT NULL,
  difficulty_level VARCHAR(32) NOT NULL DEFAULT 'MEDIUM',
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE questions
  ADD COLUMN IF NOT EXISTS subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS academic_unit_id UUID REFERENCES academic_units(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS question_text TEXT,
  ADD COLUMN IF NOT EXISTS question_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS explanation TEXT,
  ADD COLUMN IF NOT EXISTS default_marks NUMERIC(7,2) NOT NULL DEFAULT 1.00,
  ADD COLUMN IF NOT EXISTS default_negative_marks NUMERIC(7,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS language_code VARCHAR(16) NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS version_number INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_questions_bank_status
  ON questions (question_bank_id, status, difficulty_level);

-- 3. Question Options (compatible with 0001_initial_schema.sql)
CREATE TABLE IF NOT EXISTS question_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  option_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE question_options
  ADD COLUMN IF NOT EXISTS question_id UUID REFERENCES questions(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS option_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS sequence_number INT NOT NULL DEFAULT 1;

-- 4. Question Resources
CREATE TABLE IF NOT EXISTS question_resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  resource_id UUID NOT NULL REFERENCES learning_resources(id) ON DELETE CASCADE,
  resource_role VARCHAR(32) NOT NULL DEFAULT 'PROMPT_MEDIA',
  sequence_number INT NOT NULL DEFAULT 1
);

-- 5. Question Reviews
CREATE TABLE IF NOT EXISTS question_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  review_status VARCHAR(32) NOT NULL,
  comments TEXT,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Quizzes
CREATE TABLE IF NOT EXISTS quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(255) NOT NULL,
  description TEXT,
  course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
  subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
  quiz_type VARCHAR(32) NOT NULL DEFAULT 'PRACTICE',
  duration_minutes INT NOT NULL DEFAULT 30 CHECK (duration_minutes > 0),
  total_marks NUMERIC(7,2) NOT NULL DEFAULT 0,
  passing_marks NUMERIC(7,2) NOT NULL DEFAULT 0,
  attempt_limit INT NOT NULL DEFAULT 3,
  randomise_questions BOOLEAN NOT NULL DEFAULT FALSE,
  randomise_options BOOLEAN NOT NULL DEFAULT FALSE,
  result_policy VARCHAR(32) NOT NULL DEFAULT 'IMMEDIATE',
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Quiz Questions
CREATE TABLE IF NOT EXISTS quiz_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
  question_version INT NOT NULL DEFAULT 1,
  marks NUMERIC(7,2) NOT NULL CHECK (marks > 0),
  negative_marks NUMERIC(7,2) NOT NULL DEFAULT 0,
  sequence_number INT NOT NULL DEFAULT 1,
  CONSTRAINT uq_quiz_question_seq UNIQUE (quiz_id, sequence_number)
);

-- 8. Examinations (compatible with 0001_initial_schema.sql)
CREATE TABLE IF NOT EXISTS examinations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
  institution_id UUID,
  title VARCHAR(255) NOT NULL,
  duration_minutes INT NOT NULL,
  total_marks NUMERIC(7,2) NOT NULL DEFAULT 0,
  passing_marks NUMERIC(7,2) NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE examinations
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS start_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS end_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS examination_policy JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE RESTRICT;

-- 9. Examination Targets
CREATE TABLE IF NOT EXISTS examination_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  examination_id UUID NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
  target_type VARCHAR(32) NOT NULL,
  target_id UUID NOT NULL,
  CONSTRAINT uq_examination_target UNIQUE (examination_id, target_type, target_id)
);

-- 10. Examination Attempts (compatible with 0001_initial_schema.sql)
CREATE TABLE IF NOT EXISTS examination_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  examination_id UUID NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt_number INT NOT NULL DEFAULT 1,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_exam_attempt_number UNIQUE (examination_id, student_id, attempt_number)
);

ALTER TABLE examination_attempts
  ADD COLUMN IF NOT EXISTS attempt_status VARCHAR(32) NOT NULL DEFAULT 'IN_PROGRESS',
  ADD COLUMN IF NOT EXISTS server_deadline_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS total_marks NUMERIC(7,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS marks_obtained NUMERIC(7,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS result_status VARCHAR(32) NOT NULL DEFAULT 'PENDING';

CREATE INDEX IF NOT EXISTS idx_exam_attempts_student
  ON examination_attempts (student_id, attempt_status);

-- 11. Examination Attempt Questions (Immutable Question Snapshots)
CREATE TABLE IF NOT EXISTS examination_attempt_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES examination_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
  question_version INT NOT NULL DEFAULT 1,
  question_snapshot JSONB NOT NULL,
  marks NUMERIC(7,2) NOT NULL,
  negative_marks NUMERIC(7,2) NOT NULL DEFAULT 0,
  sequence_number INT NOT NULL
);

-- 12. Examination Answers
CREATE TABLE IF NOT EXISTS examination_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_question_id UUID NOT NULL UNIQUE REFERENCES examination_attempt_questions(id) ON DELETE CASCADE,
  answer_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  awarded_marks NUMERIC(7,2),
  is_correct BOOLEAN,
  evaluation_status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  evaluated_at TIMESTAMPTZ
);

-- 13. Examination Results (compatible with 0001_initial_schema.sql)
CREATE TABLE IF NOT EXISTS examination_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL UNIQUE REFERENCES examination_attempts(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE examination_results
  ADD COLUMN IF NOT EXISTS total_marks NUMERIC(7,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS marks_obtained NUMERIC(7,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pass_status VARCHAR(16) NOT NULL DEFAULT 'FAIL';

-- 14. Examination Audit Logs
CREATE TABLE IF NOT EXISTS examination_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  examination_id UUID NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
  actor_user_id UUID NOT NULL,
  action VARCHAR(64) NOT NULL,
  event_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
