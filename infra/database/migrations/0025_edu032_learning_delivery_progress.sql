-- EDU-032: Course Content Delivery, Lesson Player & Learning Progress Tracking
-- Migration: 0025_edu032_learning_delivery_progress.sql
-- Depends on: 0024_edu031_learning_content_catalogue.sql

-- 1. Student Course Progress
CREATE TABLE IF NOT EXISTS student_course_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  course_version_id UUID REFERENCES course_versions(id) ON DELETE SET NULL,
  total_required_lessons INT NOT NULL DEFAULT 0,
  completed_lessons INT NOT NULL DEFAULT 0,
  progress_percentage NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  course_status VARCHAR(32) NOT NULL DEFAULT 'NOT_STARTED',
  last_accessed_lesson_id UUID REFERENCES course_lessons(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ,
  last_accessed_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_student_course_progress UNIQUE (student_id, course_id, course_version_id)
);

CREATE INDEX IF NOT EXISTS idx_student_course_progress_student
  ON student_course_progress (student_id, last_accessed_at DESC);

-- 2. Student Module Progress
CREATE TABLE IF NOT EXISTS student_module_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module_id UUID NOT NULL REFERENCES course_modules(id) ON DELETE CASCADE,
  total_required_lessons INT NOT NULL DEFAULT 0,
  completed_lessons INT NOT NULL DEFAULT 0,
  progress_percentage NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  module_status VARCHAR(32) NOT NULL DEFAULT 'NOT_STARTED',
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_student_module_progress UNIQUE (student_id, module_id)
);

CREATE INDEX IF NOT EXISTS idx_student_module_progress_student
  ON student_module_progress (student_id, module_id);

-- 3. Student Lesson Progress
CREATE TABLE IF NOT EXISTS student_lesson_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES course_lessons(id) ON DELETE CASCADE,
  course_version_id UUID REFERENCES course_versions(id) ON DELETE SET NULL,
  lesson_status VARCHAR(32) NOT NULL DEFAULT 'NOT_STARTED',
  progress_percentage NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  last_content_block_id UUID REFERENCES lesson_content_blocks(id) ON DELETE SET NULL,
  last_video_position_seconds INT NOT NULL DEFAULT 0,
  watched_seconds INT NOT NULL DEFAULT 0,
  last_document_page INT NOT NULL DEFAULT 1,
  last_client_occurred_at TIMESTAMPTZ,
  first_accessed_at TIMESTAMPTZ,
  last_accessed_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_student_lesson_progress UNIQUE (student_id, lesson_id)
);

CREATE INDEX IF NOT EXISTS idx_student_lesson_progress_student
  ON student_lesson_progress (student_id, last_accessed_at DESC);

-- 4. Idempotent Student Learning Events (Multi-device & Offline Sync)
CREATE TABLE IF NOT EXISTS student_learning_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  module_id UUID REFERENCES course_modules(id) ON DELETE SET NULL,
  lesson_id UUID REFERENCES course_lessons(id) ON DELETE SET NULL,
  event_type VARCHAR(64) NOT NULL,
  event_id VARCHAR(128) NOT NULL,
  device_id VARCHAR(128),
  event_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_student_learning_event_id UNIQUE (student_id, event_id)
);

CREATE INDEX IF NOT EXISTS idx_student_learning_events_student_time
  ON student_learning_events (student_id, occurred_at DESC);

-- 5. Student Resource Access Logs
CREATE TABLE IF NOT EXISTS student_resource_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  resource_id UUID NOT NULL REFERENCES learning_resources(id) ON DELETE CASCADE,
  lesson_id UUID REFERENCES course_lessons(id) ON DELETE SET NULL,
  access_type VARCHAR(32) NOT NULL,
  device_id VARCHAR(128),
  accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_resource_access_student
  ON student_resource_access_logs (student_id, accessed_at DESC);
