-- Read-only checks for migration 0029. Every row of the result should show pass = true.
WITH expected_columns(t, c) AS (
    VALUES
    ('education_levels','sequence_order'),
    ('course_lessons','lesson_type'), ('course_lessons','duration_minutes'), ('course_lessons','is_preview'),
    ('course_lessons','is_mandatory'), ('course_lessons','learning_objectives'),
    ('lesson_content_blocks','content_payload'),
    ('learning_resources','title'), ('learning_resources','external_url'), ('learning_resources','checksum_sha256'),
    ('learning_resources','duration_seconds'), ('learning_resources','scan_status'),
    ('learning_resources','access_level'), ('learning_resources','status'),
    ('lesson_resource_links','display_order'), ('lesson_resource_links','is_downloadable'),
    ('content_publication_reviews','course_version_id'), ('content_publication_reviews','decision'),
    ('content_publication_reviews','review_notes'),
    ('content_access_rules','course_id'), ('content_access_rules','course_version_id'),
    ('content_access_rules','requires_enrolment'), ('content_access_rules','allow_preview_lessons'),
    ('content_access_rules','allow_downloads'),
    ('content_audit_logs','action_type'), ('content_audit_logs','entity_type'),
    ('content_audit_logs','entity_id'), ('content_audit_logs','details')
),
cols AS (
    SELECT table_name::text t, column_name::text c, is_nullable::text n
    FROM information_schema.columns WHERE table_schema = 'public'
)
SELECT 'A. 28 Prisma columns present' AS check_name,
       count(cols.c) = 28 AS pass, count(cols.c)::text AS actual
FROM expected_columns e LEFT JOIN cols USING (t, c)
UNION ALL
SELECT 'B. 3 default-supplying triggers', count(*) = 3, count(*)::text
FROM pg_trigger WHERE tgname IN
    ('trg_lesson_resource_links_title','trg_learning_resources_file_name','trg_question_options_label')
UNION ALL
SELECT 'C1. superseded columns now nullable', count(*) = 6, count(*)::text
FROM cols WHERE n = 'YES' AND (t, c) IN
    (('assignments','tutor_id'), ('assignment_evaluations','evaluator_user_id'), ('assignment_evaluations','score'),
     ('question_options','question_version_id'), ('examination_results','total_score'), ('examination_results','passed'))
UNION ALL
SELECT 'C2. file-or-URL check exists', count(*) = 1, count(*)::text
FROM pg_constraint WHERE conname = 'learning_resources_file_or_url_check'
UNION ALL
SELECT 'D. tightened columns NOT NULL', count(*) = 23, count(*)::text
FROM cols WHERE n = 'NO' AND (t, c) IN
    (('notifications','recipient_user_id'), ('notifications','notification_type'), ('notifications','category'),
     ('notifications','title'), ('notifications','message'), ('notifications','source_module'),
     ('notification_preferences','notification_category'),
     ('tutor_qualifications','qualification_name'), ('tutor_qualifications','institution_name'),
     ('tutor_experience','organisation_name'), ('tutor_experience','designation'),
     ('assignments','created_by'), ('assignments','start_at'), ('assignments','due_at'),
     ('assignment_evaluations','evaluator_id'), ('question_banks','created_by'),
     ('questions','question_text'), ('questions','created_by'), ('question_options','question_id'),
     ('examinations','start_at'), ('examinations','end_at'), ('examinations','created_by'),
     ('examination_attempts','server_deadline_at'))
UNION ALL
SELECT 'D. 5 unique indexes', count(*) = 5, count(*)::text
FROM pg_indexes WHERE schemaname = 'public' AND indexname IN
    ('course_lessons_module_id_sequence_number_key','lesson_content_blocks_lesson_id_sequence_number_key',
     'courses_course_code_key','notifications_idempotency_key_key','tutor_reviews_entitlement_id_key')
UNION ALL
SELECT 'No tables lost (expect 257)', count(*) = 257, count(*)::text
FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY 1;
