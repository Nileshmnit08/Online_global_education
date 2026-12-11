-- =============================================================================
-- EDU-023: Student Notifications, Announcements & Communication Centre
-- Migration: 0017_edu023_notifications_announcements.sql
-- Depends on: 0016_edu022_student_study_planner.sql
-- =============================================================================

BEGIN;

-- 1. Central In-App Notifications (compatible with pre-existing 0001 notifications table)
CREATE TABLE IF NOT EXISTS notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    recipient_user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    template_code varchar(64),
    payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    idempotency_key varchar(160) UNIQUE,
    notification_type varchar(64),
    category varchar(32),
    title varchar(200),
    message text,
    source_module varchar(64),
    source_record_id uuid,
    priority varchar(16) NOT NULL DEFAULT 'MEDIUM',
    deep_link_type varchar(64),
    deep_link_reference varchar(255),
    read_at timestamptz,
    archived_at timestamptz,
    expires_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE notifications
    ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS recipient_user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS template_code varchar(64),
    ADD COLUMN IF NOT EXISTS payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS idempotency_key varchar(160),
    ADD COLUMN IF NOT EXISTS notification_type varchar(64),
    ADD COLUMN IF NOT EXISTS category varchar(32),
    ADD COLUMN IF NOT EXISTS title varchar(200),
    ADD COLUMN IF NOT EXISTS message text,
    ADD COLUMN IF NOT EXISTS source_module varchar(64),
    ADD COLUMN IF NOT EXISTS source_record_id uuid,
    ADD COLUMN IF NOT EXISTS priority varchar(16) NOT NULL DEFAULT 'MEDIUM',
    ADD COLUMN IF NOT EXISTS deep_link_type varchar(64),
    ADD COLUMN IF NOT EXISTS deep_link_reference varchar(255),
    ADD COLUMN IF NOT EXISTS archived_at timestamptz,
    ADD COLUMN IF NOT EXISTS expires_at timestamptz,
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE notifications
    ALTER COLUMN user_id DROP NOT NULL,
    ALTER COLUMN template_code DROP NOT NULL;

UPDATE notifications
SET recipient_user_id = user_id
WHERE recipient_user_id IS NULL AND user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_notif_idempotency_key
    ON notifications(idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notif_recipient_created ON notifications(recipient_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_recipient_category ON notifications(recipient_user_id, category);
CREATE INDEX IF NOT EXISTS idx_notif_recipient_read ON notifications(recipient_user_id, read_at);

-- 2. Notification Delivery Attempts (separate from read status)
CREATE TABLE IF NOT EXISTS notification_delivery_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_id uuid NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
    delivery_channel varchar(24) NOT NULL
        CHECK (delivery_channel IN ('IN_APP', 'PUSH', 'EMAIL')),
    provider_name varchar(64) NOT NULL,
    delivery_status varchar(24) NOT NULL DEFAULT 'QUEUED'
        CHECK (delivery_status IN ('QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'DEAD_LETTER')),
    provider_message_id varchar(160),
    attempt_number integer NOT NULL DEFAULT 1,
    attempted_at timestamptz NOT NULL DEFAULT now(),
    delivered_at timestamptz,
    failure_reason text
);

CREATE INDEX IF NOT EXISTS idx_nda_notification_id ON notification_delivery_attempts(notification_id);
CREATE INDEX IF NOT EXISTS idx_nda_status ON notification_delivery_attempts(delivery_status);

-- 3. User Device Tokens (multi-device push support)
CREATE TABLE IF NOT EXISTS user_device_tokens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id varchar(160) NOT NULL,
    platform varchar(24) NOT NULL CHECK (platform IN ('ANDROID', 'IOS', 'WEB')),
    push_provider varchar(48) NOT NULL DEFAULT 'FCM',
    device_token varchar(512) NOT NULL,
    token_status varchar(24) NOT NULL DEFAULT 'ACTIVE'
        CHECK (token_status IN ('ACTIVE', 'EXPIRED', 'INVALID', 'REVOKED')),
    last_used_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_udt_user_status ON user_device_tokens(user_id, token_status);

-- 4. Notification Preferences (compatible with pre-existing 0001 notification_preferences table)
CREATE TABLE IF NOT EXISTS notification_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel varchar(24) NOT NULL,
    category varchar(32),
    is_enabled boolean NOT NULL DEFAULT true,
    notification_category varchar(32),
    enabled boolean NOT NULL DEFAULT true,
    quiet_hours_start varchar(8),
    quiet_hours_end varchar(8),
    timezone varchar(64) NOT NULL DEFAULT 'UTC',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE notification_preferences
    ADD COLUMN IF NOT EXISTS category varchar(32),
    ADD COLUMN IF NOT EXISTS is_enabled boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS notification_category varchar(32),
    ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS quiet_hours_start varchar(8),
    ADD COLUMN IF NOT EXISTS quiet_hours_end varchar(8),
    ADD COLUMN IF NOT EXISTS timezone varchar(64) NOT NULL DEFAULT 'UTC';

ALTER TABLE notification_preferences
    ALTER COLUMN category DROP NOT NULL;

UPDATE notification_preferences
SET notification_category = category,
    enabled = is_enabled
WHERE notification_category IS NULL AND category IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_np_user_cat_channel
    ON notification_preferences(user_id, notification_category, channel);
CREATE INDEX IF NOT EXISTS idx_np_user_id ON notification_preferences(user_id);

-- 5. Announcements
CREATE TABLE IF NOT EXISTS announcements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title varchar(200) NOT NULL,
    message text NOT NULL,
    category varchar(32) NOT NULL DEFAULT 'INSTITUTION',
    priority varchar(16) NOT NULL DEFAULT 'MEDIUM'
        CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    target_type varchar(32) NOT NULL DEFAULT 'ALL_STUDENTS'
        CHECK (target_type IN ('ALL_STUDENTS', 'INSTITUTION', 'COURSE', 'ACADEMIC_GROUP', 'ACADEMIC_CONTEXT')),
    academic_context_id uuid,
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    academic_group_id uuid REFERENCES academic_groups(id) ON DELETE SET NULL,
    publish_at timestamptz,
    expires_at timestamptz,
    publication_status varchar(24) NOT NULL DEFAULT 'DRAFT'
        CHECK (publication_status IN ('DRAFT', 'PUBLISHED', 'CANCELLED', 'EXPIRED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ann_status_publish ON announcements(publication_status, publish_at);

-- 6. Announcement Audiences
CREATE TABLE IF NOT EXISTS announcement_audiences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    announcement_id uuid NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
    audience_type varchar(32) NOT NULL,
    audience_reference_id uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_aa_announcement_id ON announcement_audiences(announcement_id);

-- 7. Announcement Attachments
CREATE TABLE IF NOT EXISTS announcement_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    announcement_id uuid NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
    storage_reference varchar(512) NOT NULL,
    file_name varchar(255) NOT NULL,
    mime_type varchar(128) NOT NULL,
    file_size integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_aat_announcement_id ON announcement_attachments(announcement_id);

COMMIT;
