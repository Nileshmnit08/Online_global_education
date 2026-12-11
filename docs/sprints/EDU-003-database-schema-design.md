# EDU-003 — Database Schema Design & Entity Relationship Diagram

**Project:** International Online Education Platform  
**Sprint ID:** EDU-003  
**Phase:** Architecture & Foundation  
**Dependency:** [EDU-001](./EDU-001-master-prd-architecture-baseline.md), [EDU-002](./EDU-002-system-architecture-blueprint.md)  
**Status:** IN REVIEW – Deliverables Drafted

---

## 1. Sprint Objective & Design Principles

Design a scalable, PostgreSQL-first relational database architecture covering all 16 logical domains across the education ecosystem:

1. **PostgreSQL Primary Database** with `uuid` primary keys (`gen_random_uuid()` / UUIDv7).
2. **Consistent `snake_case` naming** across all schemas, tables, columns, constraints, and indexes.
3. **Strict referential integrity** via foreign-key constraints and junction tables for M:N relationships.
4. **UTC timestamps** (`timestamptz`) with `created_at` and `updated_at` on every table.
5. **Explicit lifecycle `status` columns** and check constraints.
6. **Transactional consistency** for financial ledgers and assessment/examination records.
7. **Tenant isolation (`institution_id`)** and PostgreSQL Row-Level Security (RLS) designed in before institutional onboarding.
8. **Zero hardcoded academic levels or countries** — all driven by configuration tables.

---

## 2. Complete Database Domain Map (16 Domains)

| Domain | Code | Owning NestJS Module(s) | Tables |
|---|---|---|---|
| **A. Identity & Access Management** | `IAM` | `identity`, `users` | `users`, `user_profiles`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_sessions`, `user_devices`, `authentication_providers`, `audit_logs` |
| **B. Geography & Configuration** | `GEO` | `administration` | `countries`, `regions`, `time_zones`, `currencies`, `languages`, `system_settings` |
| **C. Institutional Management** | `INST` | `administration`, `identity` | `institutions`, `institution_branches`, `institution_settings`, `institution_members`, `institution_roles` |
| **D. Academic Management** | `ACAD` | `academics`, `curricula` | `education_verticals`, `education_systems`, `curricula`, `curriculum_versions`, `education_levels`, `grades`, `subjects`, `subject_categories`, `chapters`, `topics`, `subtopics`, `learning_objectives`, `academic_prerequisites`, `curriculum_subjects` |
| **E. Student Management** | `STUD` | `students` | `students`, `student_academic_profiles`, `student_enrollments`, `student_goals`, `student_preferences`, `student_learning_progress` |
| **F. Parent Management** | `PAR` | `parents` | `parents`, `parent_student_relationships`, `parent_consents`, `parent_notifications` |
| **G. Tutor Management** | `TUT` | `tutors` | `tutors`, `tutor_qualifications`, `tutor_experience`, `tutor_subjects`, `tutor_availability`, `tutor_verifications`, `tutor_reviews`, `tutor_payout_profiles` |
| **H. Course & Learning Management** | `CRS` | `courses`, `enrollments`, `learning` | `courses`, `course_categories`, `course_subjects`, `course_curricula`, `course_modules`, `lessons`, `lesson_resources`, `learning_paths`, `learning_path_items`, `course_enrollments`, `lesson_progress` |
| **I. Live Classes** | `LIVE` | `live-classes` | `live_classes`, `live_class_participants`, `live_class_schedules`, `live_class_attendance`, `live_class_recordings`, `live_class_resources` |
| **J. Content Management** | `CNT` | `content` | `content_assets`, `content_categories`, `content_versions`, `content_access_permissions`, `content_translations` |
| **K. Assignment Management** | `ASGN` | `assignments` | `assignments`, `assignment_questions`, `assignment_submissions`, `submission_attachments`, `assignment_evaluations`, `tutor_feedback` |
| **L. Question Bank & Examination** | `EXAM` | `question-bank`, `examinations` | `question_banks`, `questions`, `question_options`, `question_tags`, `question_versions`, `examinations`, `examination_sections`, `examination_questions`, `examination_attempts`, `examination_responses`, `examination_results` |
| **M. Assessment & Progress** | `ASSM` | `assessments` | `assessments`, `assessment_attempts`, `assessment_scores`, `learning_outcomes`, `student_skill_progress`, `performance_reports` |
| **N. Finance** | `FIN` | `payments`, `subscriptions` | `products`, `pricing_plans`, `subscriptions`, `subscription_items`, `invoices`, `payments`, `payment_transactions`, `refunds`, `payment_webhook_events`, `tutor_payouts`, `discount_coupons`, `financial_ledger_entries` |
| **O. AI Learning** | `AI` | `ai-engine` (FastAPI) | `ai_sessions`, `ai_messages`, `ai_requests`, `ai_usage_records`, `ai_feedback`, `ai_recommendations`, `ai_generated_questions`, `ai_answer_verifications` |
| **P. Notifications & Support** | `NOTIF` | `notifications`, `support` | `notification_templates`, `notifications`, `notification_preferences`, `notification_delivery_logs`, `support_tickets`, `support_messages` |

---

## 3. Entity Relationship Diagrams (ERD)

### 3.1 Identity, Profiles, Parents & Institutions

```mermaid
erDiagram
    users ||--o| user_profiles : "has profile"
    users ||--o{ user_roles : "assigned"
    roles ||--o{ user_roles : "granted to"
    roles ||--o{ role_permissions : "has"
    permissions ||--o{ role_permissions : "included in"
    users ||--o{ user_sessions : "owns"
    users ||--o{ user_devices : "uses"
    users ||--o{ authentication_providers : "linked"
    users ||--o| students : "is student"
    users ||--o| parents : "is parent"
    users ||--o| tutors : "is tutor"
    parents ||--o{ parent_student_relationships : "guardian of"
    students ||--o{ parent_student_relationships : "cared for by"
    parents ||--o{ parent_consents : "grants"
    students ||--o{ parent_consents : "subject of"
    institutions ||--o{ institution_branches : "has"
    institutions ||--o{ institution_members : "employs/enrolls"
    users ||--o{ institution_members : "belongs to"
```

### 3.2 Academic Taxonomy (School & Professional)

```mermaid
erDiagram
    countries ||--o{ education_systems : "defines"
    education_verticals ||--o{ education_systems : "categorizes"
    education_systems ||--o{ curricula : "contains"
    curricula ||--o{ curriculum_versions : "versioned by"
    curriculum_versions ||--o{ education_levels : "defines levels"
    education_levels ||--o{ grades : "maps to"
    curriculum_versions ||--o{ curriculum_subjects : "includes"
    subjects ||--o{ curriculum_subjects : "mapped in"
    subject_categories ||--o{ subjects : "groups"
    curriculum_subjects ||--o{ chapters : "divided into"
    chapters ||--o{ topics : "contains"
    topics ||--o{ subtopics : "breaks down into"
    topics ||--o{ learning_objectives : "targets"
    topics ||--o{ academic_prerequisites : "requires/unlocks"
```

### 3.3 Courses, Learning, Live Classes & Content

```mermaid
erDiagram
    tutors ||--o{ courses : "teaches"
    courses ||--o{ course_modules : "structured into"
    course_modules ||--o{ lessons : "contains"
    lessons ||--o{ lesson_resources : "attaches"
    content_assets ||--o{ lesson_resources : "referenced by"
    content_assets ||--o{ content_versions : "versioned by"
    students ||--o{ course_enrollments : "enrolls in"
    courses ||--o{ course_enrollments : "has"
    course_enrollments ||--o{ lesson_progress : "tracks"
    courses ||--o{ live_classes : "schedules"
    live_classes ||--o{ live_class_participants : "attends"
    live_classes ||--o{ live_class_attendance : "logs"
    live_classes ||--o{ live_class_recordings : "records"
```

### 3.4 Assessment, Question Bank, Finance & AI

```mermaid
erDiagram
    question_banks ||--o{ questions : "contains"
    questions ||--o{ question_options : "has choices"
    questions ||--o{ question_versions : "versioned"
    examinations ||--o{ examination_sections : "has"
    examination_sections ||--o{ examination_questions : "includes"
    examinations ||--o{ examination_attempts : "taken in"
    students ||--o{ examination_attempts : "attempts"
    examination_attempts ||--o{ examination_responses : "answers"
    examination_attempts ||--o| examination_results : "produces"
    users ||--o{ subscriptions : "subscribes"
    pricing_plans ||--o{ subscriptions : "defines"
    users ||--o{ invoices : "billed"
    invoices ||--o{ payments : "paid by"
    payments ||--o{ payment_transactions : "executes"
    payments ||--o{ refunds : "refunded via"
    financial_ledger_entries }o--|| invoices : "posts to"
    users ||--o{ ai_sessions : "initiates"
    ai_sessions ||--o{ ai_messages : "contains"
    ai_sessions ||--o{ ai_usage_records : "meters"
```

---

## 4. Relationship Cardinality Matrix (Core 16 Relationships)

| # | Relationship | Cardinality | Implementation Mechanism |
|---|---|---|---|
| 1 | User → Roles | `M:N` | `user_roles` junction table (`user_id`, `role_id`, `institution_id`) |
| 2 | User → Student / Tutor / Parent Profile | `1:0..1` per role | Shared `users.id` referenced by `students.user_id`, `tutors.user_id`, `parents.user_id` |
| 3 | Parent → Students | `M:N` | `parent_student_relationships` (`parent_id`, `student_id`, `relationship_type`, `is_primary_guardian`) |
| 4 | Student → Academic Enrollments | `1:N` | `student_enrollments` linking `student_id` to `curriculum_version_id` & `education_level_id` |
| 5 | Curriculum → Education Levels | `1:N` | `education_levels.curriculum_version_id` → `curriculum_versions.id` |
| 6 | Education Level → Subjects | `M:N` | `curriculum_subjects` (`curriculum_version_id`, `education_level_id`, `subject_id`) |
| 7 | Subject → Chapters | `1:N` | `chapters.curriculum_subject_id` → `curriculum_subjects.id` |
| 8 | Chapter → Topics | `1:N` | `topics.chapter_id` → `chapters.id` |
| 9 | Course → Lessons | `1:N` (via Modules) | `courses` → `course_modules` → `lessons` |
| 10 | Tutor → Subjects | `M:N` | `tutor_subjects` (`tutor_id`, `subject_id`, `education_level_id`) |
| 11 | Student → Course Enrollments | `1:N` | `course_enrollments` (`student_id`, `course_id`, `status`) |
| 12 | Live Class → Participants | `1:N` | `live_class_participants` (`live_class_id`, `user_id`, `role`) |
| 13 | Assignment → Submissions | `1:N` | `assignment_submissions` (`assignment_id`, `student_id`) |
| 14 | Examination → Attempts | `1:N` | `examination_attempts` (`examination_id`, `student_id`, `attempt_number`) |
| 15 | Student → Assessment Results | `1:N` | `assessment_scores` & `examination_results` (`student_id`) |
| 16 | User → Payments & Invoices | `1:N` | `invoices.user_id`, `payments.user_id` |

---

## 5. Indexing Strategy

1. **Primary & Foreign Key Indexes:** Every `FOREIGN KEY` column has an explicit B-tree index (`idx_<table>_<column>`) to prevent sequential scans during joins and cascading checks.
2. **Tenant Scoping Indexes:** Composite indexes `(institution_id, status, created_at DESC)` on tenant-scoped tables (`courses`, `course_enrollments`, `live_classes`, `examinations`, `students`).
3. **Unique Natural Keys:**
   - `users(email)` (partial unique index `WHERE email IS NOT NULL AND deleted_at IS NULL`)
   - `countries(iso_code_2)`, `currencies(iso_code)`, `languages(iso_code)`
   - `payment_webhook_events(provider_code, provider_event_id)` for idempotent webhook ingestion.
   - `payments(idempotency_key)` for duplicate-payment prevention.
4. **JSONB & Array Indexes:** GIN indexes on `question_tags` / metadata columns where tag filtering is frequent.
5. **Time-Series / Audit Indexes:** BRIN or composite B-tree indexes `(created_at DESC)` on `audit_logs`, `financial_ledger_entries`, and `ai_usage_records`.

---

## 6. Tenant Isolation Strategy

- **Nullable `institution_id`:** Core B2C users (`institution_id IS NULL`) and institutional users (`institution_id IS NOT NULL`) coexist cleanly in the same schema.
- **PostgreSQL Row-Level Security (RLS):** Enabled on tenant-scoped tables (`student_academic_profiles`, `course_enrollments`, `live_classes`, `assignments`, `examinations`, `assessment_scores`, `performance_reports`).
- **Session Context:** The NestJS database middleware sets `SET LOCAL app.current_institution_id = '<uuid>'` and `SET LOCAL app.bypass_rls = 'false'` on each institutional request transaction, ensuring database-level isolation even if an application query omits a `WHERE` clause.

---

## 7. Data Retention, Immutability & Audit Strategy

1. **Financial Immutability:** `financial_ledger_entries`, `payment_transactions`, and `audit_logs` are **append-only** (enforced via PostgreSQL `BEFORE UPDATE OR DELETE` trigger raising an exception). Corrections are posted as compensating/reversal entries.
2. **Soft Deletion:** Applied only to user-facing catalog/profile entities (`users`, `courses`, `questions`, `content_assets`) via `deleted_at`. Never used to hide financial or exam audit history.
3. **COPPA / GDPR Erasure:** Minor/user erasure anonymizes PII fields (`email`, `phone`, `full_name`, `avatar_url`) in `users`/`user_profiles` while preserving anonymized referential integrity for financial and academic aggregate records.
4. **AI Privacy:** `ai_messages` and `ai_requests` store redacted/tokenized prompts (`pii_redacted = true`) with configurable TTL retention policies.

---

## 8. PostgreSQL Migration Strategy

- **Tooling:** Versioned forward-only SQL migrations (`infra/database/migrations/NNNN_<description>.sql`) executed via migration runner (TypeORM/Prisma/Flyway-compatible SQL) in CI/CD before deploying new application containers.
- **Zero-Downtime Rules:**
  - Never rename or drop active columns in a single release; use expand-and-contract (add new column → backfill → switch reads/writes → drop old column in next sprint).
  - Create large indexes using `CREATE INDEX CONCURRENTLY` in production.
- **Validation:** Every migration must pass against a clean PostgreSQL container + seed & validation test suite in CI.

---

## 9. EDU-003 Deliverables Index

1. **Database Domain Map & ERDs:** Sections 2–4 above.
2. **Table Inventory & Column-Level Data Dictionary:** [docs/database/data-dictionary.md](../database/data-dictionary.md)
3. **Initial PostgreSQL SQL Schema:** [infra/database/migrations/0001_initial_schema.sql](../../infra/database/migrations/0001_initial_schema.sql)
4. **Database Validation & Test Suite:** [infra/database/tests/0001_schema_validation.sql](../../infra/database/tests/0001_schema_validation.sql)
5. **Database Design Review Document:** [docs/database/database-design-review.md](../database/database-design-review.md)

---

## 10. Acceptance Criteria

EDU-003 will be completed only when:
1. All 16 database domains are documented.
2. All core entities are identified.
3. Relationships and cardinalities are documented.
4. ERD is reviewed.
5. Data dictionary is approved.
6. Tenant isolation is reviewed.
7. Financial integrity requirements are documented.
8. SQL schema and migrations are validated in a development database.
9. Database tests pass.
10. Architecture and business owner approve the schema.

**Next Sprint:** EDU-004 — Security, Authentication & Authorisation Architecture.
