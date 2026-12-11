-- EDU-035: Learning Analytics, Student Performance & Progress Intelligence
-- Migration: 0028_edu035_learning_analytics.sql
-- Depends on: 0025_edu032_learning_delivery_progress.sql, 0026_edu033_assignments_submissions.sql, 0027_edu034_question_bank_examinations.sql

-- 1. Configurable KPI Metric Definitions
CREATE TABLE IF NOT EXISTS analytics_metric_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  metric_code VARCHAR(64) NOT NULL UNIQUE,
  metric_name VARCHAR(255) NOT NULL,
  description TEXT,
  calculation_method VARCHAR(64) NOT NULL,
  applicable_scope VARCHAR(32) NOT NULL DEFAULT 'STUDENT',
  configuration JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Student Analytics Snapshots
CREATE TABLE IF NOT EXISTS analytics_student_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  institution_id UUID,
  academic_year_id UUID,
  snapshot_date DATE NOT NULL,
  course_completion_percentage NUMERIC(5,2),
  assignment_submission_rate NUMERIC(5,2),
  assignment_average NUMERIC(5,2),
  examination_average NUMERIC(5,2),
  active_learning_days INT NOT NULL DEFAULT 0,
  total_learning_minutes INT NOT NULL DEFAULT 0,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_analytics_student_snapshot UNIQUE (student_id, snapshot_date)
);

CREATE INDEX IF NOT EXISTS idx_analytics_student_snapshots_lookup
  ON analytics_student_snapshots (student_id, snapshot_date DESC);

-- 3. Subject Analytics Snapshots
CREATE TABLE IF NOT EXISTS analytics_subject_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL,
  academic_year_id UUID,
  snapshot_date DATE NOT NULL,
  assessment_average NUMERIC(5,2),
  completed_lessons INT NOT NULL DEFAULT 0,
  total_required_lessons INT NOT NULL DEFAULT 0,
  learning_minutes INT NOT NULL DEFAULT 0,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_analytics_subject_snapshot UNIQUE (student_id, subject_id, snapshot_date)
);

-- 4. Topic-Wise Learning Performance
CREATE TABLE IF NOT EXISTS analytics_topic_performance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic_id UUID NOT NULL,
  assessment_count INT NOT NULL DEFAULT 0,
  average_score NUMERIC(5,2),
  latest_score NUMERIC(5,2),
  completion_percentage NUMERIC(5,2),
  performance_category VARCHAR(32) NOT NULL DEFAULT 'INSUFFICIENT_DATA',
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_analytics_topic_perf UNIQUE (student_id, topic_id)
);

-- 5. Rules-Based Learning Recommendations
CREATE TABLE IF NOT EXISTS analytics_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recommendation_type VARCHAR(64) NOT NULL,
  source_module VARCHAR(64) NOT NULL,
  source_record_id UUID,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  reason TEXT NOT NULL,
  priority VARCHAR(16) NOT NULL DEFAULT 'MEDIUM',
  recommendation_status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_analytics_recommendations_student
  ON analytics_recommendations (student_id, recommendation_status);

-- 6. Analytics Calculation Runs
CREATE TABLE IF NOT EXISTS analytics_calculation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  calculation_type VARCHAR(64) NOT NULL,
  scope_type VARCHAR(32) NOT NULL,
  scope_id UUID,
  calculation_status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  error_details TEXT
);

-- 7. Analytics Audit Logs
CREATE TABLE IF NOT EXISTS analytics_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL,
  action VARCHAR(64) NOT NULL,
  metric_code VARCHAR(64),
  scope_type VARCHAR(32),
  scope_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
