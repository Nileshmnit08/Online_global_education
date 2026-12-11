-- =============================================================================
-- EDU-029: Tutor Enquiries, Student-Tutor Communication & Pre-Booking Consultation
-- Migration: 0022_edu029_tutor_communication_consultations.sql
-- Depends on: 0021_edu028_tutor_discovery_publication.sql
-- =============================================================================

BEGIN;

-- 1. Tutor Enquiries
CREATE TABLE IF NOT EXISTS tutor_enquiries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE RESTRICT,
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    initiated_by_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    related_service_id uuid REFERENCES tutor_services(id) ON DELETE SET NULL,
    academic_context_id uuid,
    subject_id uuid REFERENCES subjects(id) ON DELETE SET NULL,
    course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
    enquiry_category varchar(48) NOT NULL DEFAULT 'GENERAL_ENQUIRY',
    initial_message text NOT NULL,
    preferred_language varchar(16) NOT NULL DEFAULT 'en',
    enquiry_status varchar(32) NOT NULL DEFAULT 'OPEN'
        CHECK (enquiry_status IN (
            'OPEN',
            'AWAITING_TUTOR',
            'AWAITING_STUDENT',
            'CONSULTATION_PENDING',
            'RESOLVED',
            'CLOSED',
            'REPORTED'
        )),
    last_message_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    closed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tenq_tutor_status ON tutor_enquiries(tutor_id, enquiry_status);
CREATE INDEX IF NOT EXISTS idx_tenq_student_status ON tutor_enquiries(student_id, enquiry_status);

-- 2. Tutor Conversations
CREATE TABLE IF NOT EXISTS tutor_conversations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    enquiry_id uuid NOT NULL UNIQUE REFERENCES tutor_enquiries(id) ON DELETE RESTRICT,
    conversation_status varchar(24) NOT NULL DEFAULT 'ACTIVE'
        CHECK (conversation_status IN ('ACTIVE', 'CLOSED', 'RESTRICTED')),
    last_message_id uuid,
    last_activity_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Conversation Participants
CREATE TABLE IF NOT EXISTS tutor_conversation_participants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL REFERENCES tutor_conversations(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    participant_role varchar(24) NOT NULL
        CHECK (participant_role IN ('STUDENT', 'PARENT', 'TUTOR', 'MODERATOR')),
    participant_status varchar(24) NOT NULL DEFAULT 'ACTIVE'
        CHECK (participant_status IN ('ACTIVE', 'LEFT', 'RESTRICTED')),
    joined_at timestamptz NOT NULL DEFAULT now(),
    last_read_at timestamptz,
    left_at timestamptz,
    UNIQUE (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_tcp_user_id ON tutor_conversation_participants(user_id);

-- 4. Tutor Messages
CREATE TABLE IF NOT EXISTS tutor_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL REFERENCES tutor_conversations(id) ON DELETE RESTRICT,
    sender_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    message_type varchar(24) NOT NULL DEFAULT 'TEXT',
    message_text text NOT NULL,
    message_status varchar(24) NOT NULL DEFAULT 'SENT'
        CHECK (message_status IN ('SENT', 'DELIVERED', 'READ', 'FAILED')),
    reply_to_message_id uuid,
    sent_at timestamptz NOT NULL DEFAULT now(),
    edited_at timestamptz,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tm_conv_sent ON tutor_messages(conversation_id, sent_at ASC);

-- 5. Message Attachments (private storage + malware scan status)
CREATE TABLE IF NOT EXISTS tutor_message_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id uuid NOT NULL REFERENCES tutor_messages(id) ON DELETE CASCADE,
    storage_reference varchar(512) NOT NULL,
    file_name varchar(255) NOT NULL,
    mime_type varchar(128) NOT NULL,
    file_size integer NOT NULL CHECK (file_size > 0),
    scan_status varchar(24) NOT NULL DEFAULT 'PENDING'
        CHECK (scan_status IN ('PENDING', 'CLEAN', 'INFECTED', 'FAILED')),
    uploaded_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Pre-Booking Consultation Requests
CREATE TABLE IF NOT EXISTS tutor_consultation_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    enquiry_id uuid NOT NULL REFERENCES tutor_enquiries(id) ON DELETE RESTRICT,
    tutor_id uuid NOT NULL REFERENCES tutor_profiles(id) ON DELETE RESTRICT,
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    requested_by_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    preferred_start_at timestamptz NOT NULL,
    preferred_end_at timestamptz NOT NULL,
    timezone varchar(64) NOT NULL DEFAULT 'UTC',
    consultation_format varchar(24) NOT NULL DEFAULT 'VIDEO_CALL',
    consultation_status varchar(32) NOT NULL DEFAULT 'REQUESTED'
        CHECK (consultation_status IN (
            'REQUESTED',
            'ACCEPTED',
            'DECLINED',
            'RESCHEDULE_REQUESTED',
            'CANCELLED',
            'EXPIRED'
        )),
    tutor_response text,
    responded_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (preferred_end_at > preferred_start_at)
);

-- 7. Consultation Alternative Time Proposals
CREATE TABLE IF NOT EXISTS tutor_consultation_proposals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    consultation_request_id uuid NOT NULL REFERENCES tutor_consultation_requests(id) ON DELETE CASCADE,
    proposed_start_at timestamptz NOT NULL,
    proposed_end_at timestamptz NOT NULL,
    timezone varchar(64) NOT NULL DEFAULT 'UTC',
    proposed_by_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    proposal_status varchar(24) NOT NULL DEFAULT 'PENDING'
        CHECK (proposal_status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'SUPERSEDED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (proposed_end_at > proposed_start_at)
);

-- 8. Conversation Moderation Reports
CREATE TABLE IF NOT EXISTS tutor_conversation_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL REFERENCES tutor_conversations(id) ON DELETE RESTRICT,
    reported_message_id uuid REFERENCES tutor_messages(id) ON DELETE SET NULL,
    reported_by_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    report_category varchar(48) NOT NULL,
    report_description text NOT NULL,
    moderation_status varchar(24) NOT NULL DEFAULT 'OPEN'
        CHECK (moderation_status IN ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED')),
    reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at timestamptz,
    resolution_notes text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tcr_status ON tutor_conversation_reports(moderation_status, created_at DESC);

COMMIT;
