-- Idempotent RBAC seed for EDU-ADMIN-001 (Admin Foundation & RBAC)
-- Safe to run multiple times; preserves existing roles, permissions, and assignments.

INSERT INTO roles (code, name, description, scope_type, is_system, is_active)
VALUES
  ('SUPER_ADMIN', 'Super Administrator', 'Full platform administrative control', 'PLATFORM', true, true),
  ('OPERATIONS_ADMIN', 'Operations Administrator', 'Platform operations, user support, and moderation', 'PLATFORM', true, true),
  ('ACADEMIC_ADMIN', 'Academic Administrator', 'Academic management, courses, classes, and attendance', 'PLATFORM', true, true),
  ('PLATFORM_ADMIN', 'Platform Administrator', 'Legacy platform administrator role', 'PLATFORM', true, true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO permissions (code, resource, action, module, description)
VALUES
  ('dashboard.view', 'dashboard', 'view', 'admin', 'View admin dashboard overview'),
  ('user.manage', 'user', 'manage', 'users', 'Manage member user accounts'),
  ('role.manage', 'role', 'manage', 'authorization', 'Manage RBAC roles and permissions'),
  ('audit.view', 'audit', 'view', 'authorization', 'View authorization and admin audit logs'),
  ('student.view', 'student', 'view', 'students', 'View student profiles and records'),
  ('student.create', 'student', 'create', 'students', 'Create student records'),
  ('tutor.view', 'tutor', 'view', 'tutors', 'View tutor profiles and records'),
  ('tutor.manage', 'tutor', 'manage', 'tutors', 'Verify and manage tutors'),
  ('parent.view', 'parent', 'view', 'parents', 'View parent profiles and links'),
  ('course.view', 'course', 'view', 'courses', 'View courses and curriculum'),
  ('course.create', 'course', 'create', 'courses', 'Create and edit courses'),
  ('course.manage', 'course', 'manage', 'courses', 'Publish and manage courses'),
  ('class.manage', 'class', 'manage', 'classes', 'Manage class schedules and sessions'),
  ('academic.manage', 'academic', 'manage', 'academic', 'Manage academic structure and oversight'),
  ('academic.publish', 'academic', 'publish', 'academic', 'Publish academic programs and content'),
  ('enrolment.manage', 'enrolment', 'manage', 'enrolments', 'Manage student enrolments'),
  ('enrolment.approve', 'enrolment', 'approve', 'enrolments', 'Approve or reject enrolments'),
  ('attendance.view', 'attendance', 'view', 'attendance', 'View attendance records'),
  ('attendance.manage', 'attendance', 'manage', 'attendance', 'Manage attendance records'),
  ('certificate.manage', 'certificate', 'manage', 'certificates', 'Issue and revoke certificates'),
  ('communication.manage', 'communication', 'manage', 'communication', 'Manage announcements and moderation'),
  ('report.view', 'report', 'view', 'reports', 'View analytics and operational reports'),
  ('support.manage', 'support', 'manage', 'support', 'Manage support tickets and escalations'),
  ('settings.manage', 'settings', 'manage', 'settings', 'Manage platform system settings'),
  ('payment.view', 'payment', 'view', 'payments', 'View payment records')
ON CONFLICT (code) DO NOTHING;

-- Assign default permissions to OPERATIONS_ADMIN
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN (
  'dashboard.view', 'user.manage', 'student.view', 'tutor.view', 'tutor.manage',
  'parent.view', 'course.view', 'class.manage', 'enrolment.manage', 'enrolment.approve',
  'attendance.view', 'communication.manage', 'report.view', 'support.manage'
)
WHERE r.code = 'OPERATIONS_ADMIN'
ON CONFLICT DO NOTHING;

-- Assign default permissions to ACADEMIC_ADMIN
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN (
  'dashboard.view', 'student.view', 'tutor.view', 'course.view', 'course.create',
  'course.manage', 'class.manage', 'academic.manage', 'academic.publish',
  'enrolment.manage', 'enrolment.approve', 'attendance.view', 'attendance.manage',
  'certificate.manage', 'report.view'
)
WHERE r.code = 'ACADEMIC_ADMIN'
ON CONFLICT DO NOTHING;

-- Assign least-privilege operational & academic permissions to PLATFORM_ADMIN
-- Excludes SUPER_ADMIN-only governance permissions: role.manage, settings.manage, audit.view, payment.view, student.create
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN (
  'dashboard.view', 'user.manage', 'student.view', 'tutor.view', 'tutor.manage',
  'parent.view', 'course.view', 'course.create', 'course.manage', 'class.manage',
  'academic.manage', 'academic.publish', 'enrolment.manage', 'enrolment.approve',
  'attendance.view', 'attendance.manage', 'certificate.manage', 'communication.manage',
  'report.view', 'support.manage'
)
WHERE r.code = 'PLATFORM_ADMIN'
ON CONFLICT DO NOTHING;
