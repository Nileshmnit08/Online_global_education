-- =============================================================================
-- EDU-010: RBAC & Permission Management (0006_edu010_rbac_permissions.sql)
-- Depends on: 0001_initial_schema.sql .. 0005_edu009_password_recovery.sql
-- =============================================================================

BEGIN;

DO $$ BEGIN
    CREATE TYPE role_scope_type_enum AS ENUM ('PLATFORM', 'ORGANISATION', 'INSTITUTION');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Extend roles table
ALTER TABLE roles
    ADD COLUMN IF NOT EXISTS scope_type role_scope_type_enum NOT NULL DEFAULT 'PLATFORM',
    ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- Extend permissions table
ALTER TABLE permissions
    ADD COLUMN IF NOT EXISTS module varchar(64);

UPDATE permissions SET module = COALESCE(module, resource) WHERE module IS NULL;

-- Extend user_roles table for multi-role, scope, status, and optional expiry
ALTER TABLE user_roles
    ADD COLUMN IF NOT EXISTS scope_type role_scope_type_enum NOT NULL DEFAULT 'PLATFORM',
    ADD COLUMN IF NOT EXISTS organisation_id uuid,
    ADD COLUMN IF NOT EXISTS expires_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_user_roles_institution ON user_roles(institution_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_status ON user_roles(status);

-- Immutable authorization_audit_logs
CREATE TABLE IF NOT EXISTS authorization_audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    target_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    action varchar(128) NOT NULL,
    resource_type varchar(64) NOT NULL,
    resource_id uuid,
    old_value jsonb,
    new_value jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_authz_audit_actor ON authorization_audit_logs(actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_authz_audit_target ON authorization_audit_logs(target_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_authz_audit_resource ON authorization_audit_logs(resource_type, resource_id);

CREATE TRIGGER trg_authz_audit_immutable
    BEFORE UPDATE OR DELETE ON authorization_audit_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

-- Seed all 11 platform roles
INSERT INTO roles (code, name, description, scope_type, is_system, is_active)
VALUES
    ('SUPER_ADMIN', 'Super Administrator', 'Complete platform administration', 'PLATFORM', true, true),
    ('PLATFORM_ADMIN', 'Platform Administrator', 'Platform operations', 'PLATFORM', true, true),
    ('STUDENT', 'Student', 'Learning and academic activities', 'PLATFORM', true, true),
    ('PARENT', 'Parent', 'Access to linked children information', 'PLATFORM', true, true),
    ('TUTOR', 'Tutor', 'Teaching and student management', 'PLATFORM', true, true),
    ('TEACHER', 'Teacher', 'Academic instruction', 'INSTITUTION', true, true),
    ('ACADEMIC_MANAGER', 'Academic Manager', 'Curriculum and academic management', 'PLATFORM', true, true),
    ('INSTITUTION_ADMIN', 'Institution Administrator', 'Institution-level administration', 'INSTITUTION', true, true),
    ('FINANCE_ADMIN', 'Finance Administrator', 'Fees, payments and financial reports', 'PLATFORM', true, true),
    ('SUPPORT_AGENT', 'Support Agent', 'Customer support', 'PLATFORM', true, true),
    ('CONTENT_MANAGER', 'Content Manager', 'Learning content management', 'PLATFORM', true, true)
ON CONFLICT (code) DO UPDATE SET
    scope_type = EXCLUDED.scope_type,
    is_system = true,
    is_active = true;

-- Seed initial permission catalogue
INSERT INTO permissions (code, resource, action, module, description)
VALUES
    ('student.view', 'student', 'view', 'students', 'View student profiles and records'),
    ('student.create', 'student', 'create', 'students', 'Create student records'),
    ('student.update', 'student', 'update', 'students', 'Update student records'),
    ('student.delete', 'student', 'delete', 'students', 'Deactivate student records'),
    ('tutor.view', 'tutor', 'view', 'tutors', 'View tutor profiles'),
    ('tutor.approve', 'tutor', 'approve', 'tutors', 'Approve tutor verifications'),
    ('course.view', 'course', 'view', 'courses', 'View courses and lessons'),
    ('course.create', 'course', 'create', 'courses', 'Create courses'),
    ('course.update', 'course', 'update', 'courses', 'Update courses'),
    ('course.delete', 'course', 'delete', 'courses', 'Archive courses'),
    ('assignment.view', 'assignment', 'view', 'assignments', 'View assignments'),
    ('assignment.create', 'assignment', 'create', 'assignments', 'Create assignments'),
    ('assignment.evaluate', 'assignment', 'evaluate', 'assignments', 'Evaluate student submissions'),
    ('payment.view', 'payment', 'view', 'payments', 'View payments and invoices'),
    ('payment.refund', 'payment', 'refund', 'payments', 'Issue payment refunds'),
    ('report.view', 'report', 'view', 'reports', 'View analytics and reports'),
    ('user.manage', 'user', 'manage', 'users', 'Manage user accounts and status'),
    ('role.manage', 'role', 'manage', 'authorization', 'Create, update and assign roles and permissions'),
    ('audit.view', 'audit', 'view', 'authorization', 'View authorization audit logs')
ON CONFLICT (code) DO UPDATE SET
    module = EXCLUDED.module,
    description = EXCLUDED.description;

COMMIT;
