-- =============================================================================
-- EDU-021: Parent Dashboard, Student Monitoring & Academic Progress Overview
-- Migration: 0015_edu021_parent_dashboard_monitoring.sql
-- Depends on: 0014_edu020_parent_child_linking.sql
-- =============================================================================

BEGIN;

-- Persist parent dashboard preferences (default child, academic context, layout)
CREATE TABLE IF NOT EXISTS parent_dashboard_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    default_student_id uuid REFERENCES users(id) ON DELETE SET NULL,
    default_academic_context_id uuid REFERENCES student_enrolments(id) ON DELETE SET NULL,
    preferred_dashboard_layout jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pdp_parent_user_id ON parent_dashboard_preferences(parent_user_id);

-- Audit log for parent access to sensitive student monitoring resources
CREATE TABLE IF NOT EXISTS parent_dashboard_access_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resource_type varchar(64) NOT NULL,
    access_action varchar(32) NOT NULL DEFAULT 'VIEW',
    accessed_at timestamptz NOT NULL DEFAULT now(),
    request_id varchar(128)
);

CREATE INDEX IF NOT EXISTS idx_pdal_parent_student ON parent_dashboard_access_logs(parent_user_id, student_id);
CREATE INDEX IF NOT EXISTS idx_pdal_accessed_at ON parent_dashboard_access_logs(accessed_at);

COMMIT;
