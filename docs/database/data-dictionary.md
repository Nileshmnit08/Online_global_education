# Database Table Inventory & Column-Level Data Dictionary

**Sprint:** EDU-003 — Database Schema Design & Entity Relationship Diagram  
**Database Engine:** PostgreSQL 16+ (`uuid` PKs, `timestamptz` UTC timestamps, `snake_case`)  
**Total Tables:** 121 tables across 16 logical domains (A–P)

> **Standard Columns Convention:** Every table includes `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, `created_at timestamptz NOT NULL DEFAULT now()`, and `updated_at timestamptz NOT NULL DEFAULT now()` unless explicitly noted as append-only (`audit_logs`, `financial_ledger_entries`, `payment_webhook_events`).

---

## Domain A — Identity and Access Management (`IAM`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `users` | Single canonical identity account per person | `id`, `email varchar(255)`, `phone varchar(32)`, `password_hash text`, `status varchar(32)`, `email_verified_at timestamptz`, `phone_verified_at timestamptz`, `last_login_at timestamptz`, `deleted_at timestamptz` |
| `user_profiles` | Personal display & locale attributes | `id`, `user_id uuid FK->users`, `first_name varchar(100)`, `last_name varchar(100)`, `display_name varchar(150)`, `date_of_birth date`, `avatar_url text`, `country_id uuid FK->countries`, `language_id uuid FK->languages`, `time_zone_id uuid FK->time_zones` |
| `roles` | System and custom RBAC roles | `id`, `code varchar(64) UNIQUE`, `name varchar(100)`, `description text`, `is_system boolean` |
| `permissions` | Granular capability keys | `id`, `code varchar(128) UNIQUE`, `resource varchar(64)`, `action varchar(32)`, `description text` |
| `role_permissions` | M:N mapping of roles to permissions | `id`, `role_id uuid FK->roles`, `permission_id uuid FK->permissions` |
| `user_roles` | M:N mapping of users to roles (supports multi-role) | `id`, `user_id uuid FK->users`, `role_id uuid FK->roles`, `institution_id uuid FK->institutions NULL`, `status varchar(32)`, `assigned_at timestamptz` |
| `user_sessions` | Active refresh-token & session state | `id`, `user_id uuid FK->users`, `device_id uuid FK->user_devices`, `refresh_token_hash text`, `ip_address inet`, `expires_at timestamptz`, `revoked_at timestamptz` |
| `user_devices` | Registered mobile/web devices | `id`, `user_id uuid FK->users`, `device_fingerprint varchar(255)`, `platform varchar(32)`, `push_token text`, `last_seen_at timestamptz` |
| `authentication_providers` | OAuth2 / OIDC external identity links | `id`, `user_id uuid FK->users`, `provider_code varchar(32)`, `provider_subject varchar(255)`, `linked_at timestamptz` |
| `audit_logs` | Immutable security & compliance audit trail | `id`, `actor_user_id uuid FK->users NULL`, `institution_id uuid NULL`, `action varchar(128)`, `entity_type varchar(64)`, `entity_id uuid`, `before_state jsonb`, `after_state jsonb`, `ip_address inet`, `created_at timestamptz` |
| `password_reset_tokens` | Single-use hashed password reset tokens | `id`, `user_id uuid FK->users`, `token_hash char(64) UNIQUE`, `expires_at timestamptz`, `used_at timestamptz`, `requested_ip inet` |
| `email_verifications` | Single-use hashed email verification tokens | `id`, `user_id uuid FK->users`, `email varchar(255)`, `token_hash char(64) UNIQUE`, `expires_at timestamptz`, `verified_at timestamptz` |
| `otp_verifications` | Hashed OTPs with attempt counters | `id`, `user_id uuid FK->users NULL`, `channel varchar(16)`, `destination varchar(255)`, `purpose varchar(32)`, `otp_hash char(64)`, `attempt_count smallint`, `expires_at timestamptz`, `verified_at timestamptz` |
| `security_events` | Immutable security monitoring event stream | `id`, `user_id uuid FK->users NULL`, `institution_id uuid NULL`, `event_type varchar(64)`, `severity varchar(16)`, `ip_address inet`, `user_agent text`, `device_id uuid NULL`, `metadata jsonb`, `created_at timestamptz` |

---

## Domain B — Geography and Configuration (`GEO`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `countries` | Country registry & compliance rules | `id`, `iso_code_2 char(2) UNIQUE`, `iso_code_3 char(3) UNIQUE`, `name varchar(120)`, `phone_code varchar(10)`, `digital_consent_age smallint`, `default_currency_id uuid`, `status varchar(32)` |
| `regions` | States / provinces / territories | `id`, `country_id uuid FK->countries`, `code varchar(32)`, `name varchar(120)` |
| `time_zones` | IANA timezone catalog | `id`, `iana_name varchar(64) UNIQUE`, `utc_offset_minutes integer` |
| `currencies` | ISO 4217 currency definitions | `id`, `iso_code char(3) UNIQUE`, `name varchar(64)`, `symbol varchar(8)`, `minor_unit_digits smallint` |
| `languages` | ISO 639-1/BCP-47 supported locales | `id`, `iso_code varchar(16) UNIQUE`, `name varchar(64)`, `is_rtl boolean` |
| `system_settings` | Configuration-driven platform & country settings | `id`, `scope_type varchar(32)`, `scope_id uuid NULL`, `setting_key varchar(128)`, `setting_value jsonb`, `is_encrypted boolean` |

---

## Domain C — Institutional Management (`INST`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `institutions` | Schools, colleges, and enterprise tenants | `id`, `name varchar(200)`, `code varchar(64) UNIQUE`, `institution_type varchar(32)`, `country_id uuid FK->countries`, `status varchar(32)` |
| `institution_branches` | Campuses or regional branches | `id`, `institution_id uuid FK->institutions`, `name varchar(150)`, `region_id uuid FK->regions`, `time_zone_id uuid FK->time_zones`, `status varchar(32)` |
| `institution_settings` | Tenant-specific feature & branding config | `id`, `institution_id uuid FK->institutions`, `setting_key varchar(128)`, `setting_value jsonb` |
| `institution_members` | Links users to institutions (nullable tenancy) | `id`, `institution_id uuid FK->institutions`, `branch_id uuid FK->institution_branches NULL`, `user_id uuid FK->users`, `institution_role_id uuid FK->institution_roles`, `status varchar(32)` |
| `institution_roles` | Institution-scoped role definitions | `id`, `institution_id uuid FK->institutions`, `code varchar(64)`, `name varchar(100)`, `permissions jsonb` |

---

## Domain D — Academic Management (`ACAD`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `education_verticals` | Top-level vertical (`SCHOOL`, `PROFESSIONAL`) | `id`, `code varchar(32) UNIQUE`, `name varchar(100)`, `taxonomy_config jsonb`, `status varchar(32)` |
| `education_systems` | Country/domain system (e.g., CBSE, K-12 US, Veterinary) | `id`, `vertical_id uuid FK->education_verticals`, `country_id uuid FK->countries NULL`, `code varchar(64) UNIQUE`, `name varchar(150)`, `status varchar(32)` |
| `curricula` | Named curriculum or professional program | `id`, `education_system_id uuid FK->education_systems`, `code varchar(64)`, `name varchar(150)`, `status varchar(32)` |
| `curriculum_versions` | Immutable/versioned syllabus snapshots | `id`, `curriculum_id uuid FK->curricula`, `version_label varchar(32)`, `effective_from date`, `effective_to date`, `status varchar(32)` |
| `education_levels` | Configurable level/grade/tier (no hardcoded classes) | `id`, `curriculum_version_id uuid FK->curriculum_versions`, `code varchar(64)`, `name varchar(120)`, `sort_order integer` |
| `grades` | Optional grade metadata mapped to levels | `id`, `education_level_id uuid FK->education_levels`, `label varchar(64)`, `typical_age_min smallint`, `typical_age_max smallint` |
| `subject_categories` | Broad groupings (STEM, Veterinary, Dairy, Languages) | `id`, `vertical_id uuid FK->education_verticals`, `code varchar(64) UNIQUE`, `name varchar(120)` |
| `subjects` | Reusable subject definitions | `id`, `category_id uuid FK->subject_categories`, `code varchar(64) UNIQUE`, `name varchar(150)` |
| `curriculum_subjects` | M:N mapping of subjects to curriculum versions & levels | `id`, `curriculum_version_id uuid FK->curriculum_versions`, `education_level_id uuid FK->education_levels`, `subject_id uuid FK->subjects`, `is_mandatory boolean` |
| `chapters` | Chapters/modules within a curriculum subject | `id`, `curriculum_subject_id uuid FK->curriculum_subjects`, `title varchar(200)`, `sequence_order integer` |
| `topics` | Core teaching units within a chapter | `id`, `chapter_id uuid FK->chapters`, `title varchar(200)`, `difficulty_level varchar(32)`, `sequence_order integer` |
| `subtopics` | Granular breakdown of a topic | `id`, `topic_id uuid FK->topics`, `title varchar(200)`, `sequence_order integer` |
| `learning_objectives` | Measurable outcomes mapped to topics/subtopics | `id`, `topic_id uuid FK->topics`, `subtopic_id uuid FK->subtopics NULL`, `code varchar(64)`, `statement text`, `bloom_level varchar(32)` |
| `academic_prerequisites` | Directed prerequisite graph between topics | `id`, `topic_id uuid FK->topics`, `prerequisite_topic_id uuid FK->topics`, `strength varchar(32)` |

---

## Domain E — Student Management (`STUD`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `students` | Student profile linked 1:1 to `users` | `id`, `user_id uuid UNIQUE FK->users`, `institution_id uuid FK->institutions NULL`, `student_code varchar(64) UNIQUE`, `status varchar(32)` |
| `student_academic_profiles` | Current vertical, curriculum & level | `id`, `student_id uuid FK->students`, `education_vertical_id uuid FK->education_verticals`, `curriculum_version_id uuid FK->curriculum_versions`, `education_level_id uuid FK->education_levels`, `is_primary boolean` |
| `student_enrollments` | Academic program/level enrollments | `id`, `student_id uuid FK->students`, `institution_id uuid NULL`, `curriculum_version_id uuid FK->curriculum_versions`, `education_level_id uuid FK->education_levels`, `academic_year varchar(16)`, `status varchar(32)` |
| `student_goals` | Target exams, certifications, or study goals | `id`, `student_id uuid FK->students`, `title varchar(200)`, `target_date date`, `status varchar(32)` |
| `student_preferences` | Learning style, pace, accessibility settings | `id`, `student_id uuid UNIQUE FK->students`, `daily_study_minutes integer`, `accessibility_flags jsonb` |
| `student_learning_progress` | Topic/objective mastery summary | `id`, `student_id uuid FK->students`, `topic_id uuid FK->topics`, `mastery_score numeric(5,2)`, `status varchar(32)`, `last_studied_at timestamptz` |

---

## Domain F — Parent Management (`PAR`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `parents` | Parent/guardian profile linked 1:1 to `users` | `id`, `user_id uuid UNIQUE FK->users`, `occupation varchar(120)`, `status varchar(32)` |
| `parent_student_relationships` | M:N guardian-to-student links | `id`, `parent_id uuid FK->parents`, `student_id uuid FK->students`, `relationship_type varchar(32)`, `is_primary_guardian boolean`, `can_approve_consent boolean`, `status varchar(32)` |
| `parent_consents` | Verifiable Parental Consent (COPPA/GDPR) | `id`, `parent_id uuid FK->parents`, `student_id uuid FK->students`, `consent_type varchar(64)`, `verification_method varchar(64)`, `granted_at timestamptz`, `revoked_at timestamptz`, `evidence_ref text` |
| `parent_notifications` | Parent-specific digest & alert records | `id`, `parent_id uuid FK->parents`, `student_id uuid FK->students`, `notification_type varchar(64)`, `payload jsonb`, `read_at timestamptz` |

---

## Domain G — Tutor Management (`TUT`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `tutors` | Tutor profile linked 1:1 to `users` | `id`, `user_id uuid UNIQUE FK->users`, `institution_id uuid FK->institutions NULL`, `headline varchar(200)`, `bio text`, `hourly_rate_minor bigint`, `currency_id uuid FK->currencies`, `verification_status varchar(32)`, `status varchar(32)` |
| `tutor_qualifications` | Degrees, certifications, licenses | `id`, `tutor_id uuid FK->tutors`, `title varchar(150)`, `issuing_body varchar(150)`, `year_awarded smallint`, `document_asset_id uuid NULL` |
| `tutor_experience` | Teaching and industry history | `id`, `tutor_id uuid FK->tutors`, `organization varchar(150)`, `role_title varchar(120)`, `start_date date`, `end_date date` |
| `tutor_subjects` | M:N subjects & levels a tutor teaches | `id`, `tutor_id uuid FK->tutors`, `subject_id uuid FK->subjects`, `education_level_id uuid FK->education_levels NULL` |
| `tutor_availability` | Weekly recurring & override slots | `id`, `tutor_id uuid FK->tutors`, `day_of_week smallint`, `start_time_utc time`, `end_time_utc time`, `is_active boolean` |
| `tutor_verifications` | KYC, background & credential checks | `id`, `tutor_id uuid FK->tutors`, `verification_type varchar(64)`, `status varchar(32)`, `reviewed_by uuid FK->users NULL`, `reviewed_at timestamptz` |
| `tutor_reviews` | Verified student/parent ratings | `id`, `tutor_id uuid FK->tutors`, `reviewer_user_id uuid FK->users`, `rating smallint`, `comment text` |
| `tutor_payout_profiles` | Bank/gateway payout configuration | `id`, `tutor_id uuid FK->tutors`, `currency_id uuid FK->currencies`, `payout_method varchar(32)`, `provider_account_ref varchar(255)`, `status varchar(32)` |

---

## Domain H — Course and Learning Management (`CRS`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `course_categories` | Catalog categories | `id`, `vertical_id uuid FK->education_verticals`, `name varchar(120)`, `slug varchar(120) UNIQUE` |
| `courses` | Academy, marketplace, or institutional courses | `id`, `institution_id uuid FK->institutions NULL`, `tutor_id uuid FK->tutors NULL`, `category_id uuid FK->course_categories`, `title varchar(200)`, `slug varchar(200) UNIQUE`, `delivery_mode varchar(32)`, `price_minor bigint`, `currency_id uuid FK->currencies`, `status varchar(32)`, `deleted_at timestamptz` |
| `course_subjects` | M:N courses to subjects | `id`, `course_id uuid FK->courses`, `subject_id uuid FK->subjects` |
| `course_curricula` | M:N courses to curriculum versions & levels | `id`, `course_id uuid FK->courses`, `curriculum_version_id uuid FK->curriculum_versions`, `education_level_id uuid FK->education_levels NULL` |
| `course_modules` | Ordered sections within a course | `id`, `course_id uuid FK->courses`, `title varchar(200)`, `sequence_order integer` |
| `lessons` | Individual learning units | `id`, `course_module_id uuid FK->course_modules`, `topic_id uuid FK->topics NULL`, `title varchar(200)`, `lesson_type varchar(32)`, `duration_seconds integer`, `sequence_order integer` |
| `lesson_resources` | Links lessons to S3-backed `content_assets` | `id`, `lesson_id uuid FK->lessons`, `content_asset_id uuid FK->content_assets`, `resource_role varchar(32)` |
| `learning_paths` | Structured multi-course/topic sequences | `id`, `title varchar(200)`, `education_level_id uuid FK->education_levels NULL`, `status varchar(32)` |
| `learning_path_items` | Ordered items in a learning path | `id`, `learning_path_id uuid FK->learning_paths`, `course_id uuid FK->courses NULL`, `topic_id uuid FK->topics NULL`, `sequence_order integer` |
| `course_enrollments` | M:N student enrollments in courses | `id`, `student_id uuid FK->students`, `course_id uuid FK->courses`, `institution_id uuid NULL`, `enrollment_source varchar(32)`, `status varchar(32)`, `enrolled_at timestamptz`, `expires_at timestamptz` |
| `lesson_progress` | Per-student lesson completion tracking | `id`, `course_enrollment_id uuid FK->course_enrollments`, `lesson_id uuid FK->lessons`, `completion_pct numeric(5,2)`, `status varchar(32)`, `completed_at timestamptz` |

---

## Domain I — Live Classes (`LIVE`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `live_class_schedules` | Recurring class schedule templates | `id`, `course_id uuid FK->courses NULL`, `tutor_id uuid FK->tutors`, `recurrence_rule text`, `time_zone_id uuid FK->time_zones` |
| `live_classes` | Individual scheduled live sessions | `id`, `schedule_id uuid FK->live_class_schedules NULL`, `course_id uuid FK->courses NULL`, `tutor_id uuid FK->tutors`, `institution_id uuid NULL`, `title varchar(200)`, `scheduled_start_at timestamptz`, `scheduled_end_at timestamptz`, `provider_code varchar(32)`, `provider_room_id varchar(255)`, `status varchar(32)` |
| `live_class_participants` | Invited/joined users and room roles | `id`, `live_class_id uuid FK->live_classes`, `user_id uuid FK->users`, `participant_role varchar(32)`, `status varchar(32)` |
| `live_class_attendance` | Join/leave timestamps & duration | `id`, `live_class_id uuid FK->live_classes`, `user_id uuid FK->users`, `joined_at timestamptz`, `left_at timestamptz`, `duration_seconds integer` |
| `live_class_recordings` | S3-archived class recordings | `id`, `live_class_id uuid FK->live_classes`, `content_asset_id uuid FK->content_assets`, `duration_seconds integer`, `status varchar(32)` |
| `live_class_resources` | Whiteboard snapshots & shared files | `id`, `live_class_id uuid FK->live_classes`, `content_asset_id uuid FK->content_assets`, `resource_type varchar(32)` |

---

## Domain J — Content Management (`CNT`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `content_categories` | Content classification (Video, PDF, Slide, Audio) | `id`, `code varchar(64) UNIQUE`, `name varchar(120)` |
| `content_assets` | S3 object metadata (no binary blobs in PG) | `id`, `category_id uuid FK->content_categories`, `owner_user_id uuid FK->users`, `institution_id uuid NULL`, `storage_bucket varchar(128)`, `object_key text`, `mime_type varchar(128)`, `size_bytes bigint`, `checksum_sha256 char(64)`, `status varchar(32)`, `deleted_at timestamptz` |
| `content_versions` | Versioned asset revisions | `id`, `content_asset_id uuid FK->content_assets`, `version_number integer`, `object_key text`, `is_current boolean` |
| `content_access_permissions` | Fine-grained access rules per asset | `id`, `content_asset_id uuid FK->content_assets`, `principal_type varchar(32)`, `principal_id uuid`, `access_level varchar(32)` |
| `content_translations` | Localized titles, captions, and subtitles | `id`, `content_asset_id uuid FK->content_assets`, `language_id uuid FK->languages`, `title varchar(200)`, `subtitle_object_key text` |

---

## Domain K — Assignment Management (`ASGN`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `assignments` | Course/lesson homework & tasks | `id`, `course_id uuid FK->courses`, `lesson_id uuid FK->lessons NULL`, `tutor_id uuid FK->tutors`, `institution_id uuid NULL`, `title varchar(200)`, `max_score numeric(7,2)`, `due_at timestamptz`, `status varchar(32)` |
| `assignment_questions` | Structured prompts/questions in assignment | `id`, `assignment_id uuid FK->assignments`, `question_id uuid FK->questions NULL`, `prompt_text text`, `max_score numeric(7,2)`, `sequence_order integer` |
| `assignment_submissions` | Student submission records | `id`, `assignment_id uuid FK->assignments`, `student_id uuid FK->students`, `submitted_at timestamptz`, `status varchar(32)` |
| `submission_attachments` | S3-backed student answer files | `id`, `submission_id uuid FK->assignment_submissions`, `content_asset_id uuid FK->content_assets` |
| `assignment_evaluations` | Grading scores & rubric breakdown | `id`, `submission_id uuid UNIQUE FK->assignment_submissions`, `evaluator_user_id uuid FK->users`, `score numeric(7,2)`, `rubric_scores jsonb`, `evaluated_at timestamptz` |
| `tutor_feedback` | Qualitative tutor remarks on submissions | `id`, `evaluation_id uuid FK->assignment_evaluations`, `tutor_id uuid FK->tutors`, `feedback_text text` |

---

## Domain L — Question Bank and Examination (`EXAM`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `question_banks` | Scoped question repositories | `id`, `institution_id uuid NULL`, `subject_id uuid FK->subjects`, `name varchar(200)`, `status varchar(32)` |
| `questions` | Master question identity | `id`, `question_bank_id uuid FK->question_banks`, `topic_id uuid FK->topics NULL`, `learning_objective_id uuid FK->learning_objectives NULL`, `question_type varchar(32)`, `difficulty_level varchar(32)`, `status varchar(32)`, `deleted_at timestamptz` |
| `question_versions` | Immutable question text/solution versions | `id`, `question_id uuid FK->questions`, `version_number integer`, `stem text`, `explanation text`, `is_current boolean` |
| `question_options` | Choices for MCQ/multi-select questions | `id`, `question_version_id uuid FK->question_versions`, `option_label varchar(16)`, `option_text text`, `is_correct boolean` |
| `question_tags` | Searchable tags & metadata | `id`, `question_id uuid FK->questions`, `tag_key varchar(64)`, `tag_value varchar(128)` |
| `examinations` | Formal tests & mock exams | `id`, `course_id uuid FK->courses NULL`, `institution_id uuid NULL`, `title varchar(200)`, `duration_minutes integer`, `total_marks numeric(7,2)`, `passing_marks numeric(7,2)`, `starts_at timestamptz`, `ends_at timestamptz`, `status varchar(32)` |
| `examination_sections` | Timed/subject sections within an exam | `id`, `examination_id uuid FK->examinations`, `title varchar(150)`, `sequence_order integer` |
| `examination_questions` | Questions pinned to a specific version in an exam | `id`, `examination_section_id uuid FK->examination_sections`, `question_version_id uuid FK->question_versions`, `marks numeric(6,2)`, `negative_marks numeric(6,2)`, `sequence_order integer` |
| `examination_attempts` | Student exam attempt lifecycle | `id`, `examination_id uuid FK->examinations`, `student_id uuid FK->students`, `attempt_number integer`, `started_at timestamptz`, `submitted_at timestamptz`, `status varchar(32)` |
| `examination_responses` | Individual question answers per attempt | `id`, `attempt_id uuid FK->examination_attempts`, `examination_question_id uuid FK->examination_questions`, `response_payload jsonb`, `is_correct boolean`, `marks_awarded numeric(6,2)` |
| `examination_results` | Finalized exam score & rank summary | `id`, `attempt_id uuid UNIQUE FK->examination_attempts`, `student_id uuid FK->students`, `total_score numeric(7,2)`, `percentage numeric(5,2)`, `passed boolean`, `published_at timestamptz` |

---

## Domain M — Assessment and Progress (`ASSM`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `assessments` | Diagnostic, formative, or summative assessments | `id`, `course_id uuid FK->courses NULL`, `topic_id uuid FK->topics NULL`, `institution_id uuid NULL`, `title varchar(200)`, `assessment_type varchar(32)`, `status varchar(32)` |
| `assessment_attempts` | Student assessment sessions | `id`, `assessment_id uuid FK->assessments`, `student_id uuid FK->students`, `started_at timestamptz`, `completed_at timestamptz`, `status varchar(32)` |
| `assessment_scores` | Computed scores per attempt | `id`, `attempt_id uuid UNIQUE FK->assessment_attempts`, `student_id uuid FK->students`, `score numeric(7,2)`, `max_score numeric(7,2)` |
| `learning_outcomes` | Attainment of `learning_objectives` | `id`, `student_id uuid FK->students`, `learning_objective_id uuid FK->learning_objectives`, `attainment_level varchar(32)`, `measured_at timestamptz` |
| `student_skill_progress` | Longitudinal skill/competency tracking | `id`, `student_id uuid FK->students`, `subject_id uuid FK->subjects`, `skill_code varchar(64)`, `proficiency_score numeric(5,2)` |
| `performance_reports` | Generated periodic report snapshots | `id`, `student_id uuid FK->students`, `institution_id uuid NULL`, `report_period varchar(32)`, `summary_metrics jsonb`, `generated_at timestamptz` |

---

## Domain N — Finance (`FIN`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `products` | Sellable courses, bundles, AI tiers | `id`, `product_type varchar(32)`, `reference_id uuid`, `name varchar(200)`, `status varchar(32)` |
| `pricing_plans` | Multi-currency pricing & billing intervals | `id`, `product_id uuid FK->products`, `country_id uuid FK->countries NULL`, `currency_id uuid FK->currencies`, `amount_minor bigint`, `billing_interval varchar(32)`, `status varchar(32)` |
| `discount_coupons` | Promo codes & institutional discounts | `id`, `code varchar(64) UNIQUE`, `discount_type varchar(16)`, `discount_value bigint`, `currency_id uuid FK->currencies NULL`, `valid_from timestamptz`, `valid_to timestamptz`, `max_redemptions integer` |
| `subscriptions` | Active recurring user/institution subscriptions | `id`, `user_id uuid FK->users`, `institution_id uuid NULL`, `pricing_plan_id uuid FK->pricing_plans`, `status varchar(32)`, `current_period_start timestamptz`, `current_period_end timestamptz`, `cancelled_at timestamptz` |
| `subscription_items` | Line items / seat counts on a subscription | `id`, `subscription_id uuid FK->subscriptions`, `product_id uuid FK->products`, `quantity integer` |
| `invoices` | Immutable billing documents | `id`, `invoice_number varchar(64) UNIQUE`, `user_id uuid FK->users`, `institution_id uuid NULL`, `currency_id uuid FK->currencies`, `subtotal_minor bigint`, `tax_minor bigint`, `total_minor bigint`, `status varchar(32)`, `issued_at timestamptz` |
| `payments` | Payment intents with idempotency keys | `id`, `invoice_id uuid FK->invoices`, `user_id uuid FK->users`, `idempotency_key varchar(128) UNIQUE`, `provider_code varchar(32)`, `currency_id uuid FK->currencies`, `amount_minor bigint`, `status varchar(32)` |
| `payment_transactions` | Immutable gateway attempt/settlement log | `id`, `payment_id uuid FK->payments`, `provider_transaction_id varchar(255)`, `transaction_type varchar(32)`, `amount_minor bigint`, `status varchar(32)`, `raw_status_code varchar(64)` |
| `refunds` | Refund requests & settlements | `id`, `payment_id uuid FK->payments`, `amount_minor bigint`, `reason text`, `status varchar(32)`, `processed_at timestamptz` |
| `payment_webhook_events` | Idempotent raw webhook ingestion | `id`, `provider_code varchar(32)`, `provider_event_id varchar(255)`, `event_type varchar(128)`, `payload jsonb`, `processed_at timestamptz` |
| `tutor_payouts` | Marketplace tutor earnings disbursements | `id`, `tutor_id uuid FK->tutors`, `payout_profile_id uuid FK->tutor_payout_profiles`, `currency_id uuid FK->currencies`, `amount_minor bigint`, `status varchar(32)`, `settled_at timestamptz` |
| `financial_ledger_entries` | Append-only double-entry accounting ledger | `id`, `invoice_id uuid FK->invoices NULL`, `payment_id uuid FK->payments NULL`, `account_code varchar(64)`, `entry_type varchar(16)`, `currency_id uuid FK->currencies`, `amount_minor bigint`, `created_at timestamptz` |

---

## Domain O — AI Learning (`AI`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `ai_sessions` | Conversational/tutoring AI context | `id`, `user_id uuid FK->users`, `service_type varchar(32)`, `topic_id uuid FK->topics NULL`, `status varchar(32)` |
| `ai_messages` | Redacted conversation turns | `id`, `ai_session_id uuid FK->ai_sessions`, `sender_role varchar(16)`, `content_redacted text`, `pii_redacted boolean` |
| `ai_requests` | Model routing & latency tracking | `id`, `ai_session_id uuid FK->ai_sessions`, `provider_code varchar(32)`, `model_name varchar(64)`, `latency_ms integer`, `status varchar(32)` |
| `ai_usage_records` | Token & cost metering per user/tier | `id`, `ai_request_id uuid FK->ai_requests`, `user_id uuid FK->users`, `input_tokens integer`, `output_tokens integer`, `estimated_cost_micros bigint` |
| `ai_feedback` | Student/tutor quality ratings | `id`, `ai_message_id uuid FK->ai_messages`, `user_id uuid FK->users`, `rating smallint`, `comment text` |
| `ai_recommendations` | Adaptive next-step learning suggestions | `id`, `student_id uuid FK->students`, `topic_id uuid FK->topics NULL`, `recommendation_type varchar(32)`, `rationale text`, `status varchar(32)` |
| `ai_generated_questions` | Draft questions awaiting human review | `id`, `topic_id uuid FK->topics`, `question_id uuid FK->questions NULL`, `draft_payload jsonb`, `review_status varchar(32)` |
| `ai_answer_verifications` | Symbolic math / rubric verification logs | `id`, `ai_request_id uuid FK->ai_requests`, `verifier_type varchar(32)`, `is_verified boolean`, `verification_details jsonb` |

---

## Domain P — Notifications and Support (`NOTIF`)

| Table | Purpose | Key Columns & Types |
|---|---|---|
| `notification_templates` | Localized templates per channel | `id`, `code varchar(64)`, `channel varchar(16)`, `language_id uuid FK->languages`, `subject_template text`, `body_template text` |
| `notifications` | User-facing notification inbox | `id`, `user_id uuid FK->users`, `template_code varchar(64)`, `payload jsonb`, `read_at timestamptz` |
| `notification_preferences` | Per-user channel opt-in/out | `id`, `user_id uuid FK->users`, `channel varchar(16)`, `category varchar(32)`, `is_enabled boolean` |
| `notification_delivery_logs` | Provider delivery status & retries | `id`, `notification_id uuid FK->notifications`, `channel varchar(16)`, `provider_code varchar(32)`, `status varchar(32)`, `sent_at timestamptz` |
| `support_tickets` | Customer & institutional support cases | `id`, `user_id uuid FK->users`, `institution_id uuid NULL`, `category varchar(64)`, `priority varchar(16)`, `status varchar(32)` |
| `support_messages` | Ticket conversation thread | `id`, `ticket_id uuid FK->support_tickets`, `sender_user_id uuid FK->users`, `message_body text`, `is_internal_note boolean` |
