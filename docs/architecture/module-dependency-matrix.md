# Module Dependency Matrix

**Sprint:** EDU-002 — System Architecture & Technical Blueprint  
**Purpose:** Define allowed dependencies, communication patterns, and release phasing across all 22 NestJS backend modules and the Python/FastAPI AI service.

---

## Dependency Rules

1. **Acyclic Graph:** Synchronous dependencies between modules must form a strict Directed Acyclic Graph (DAG). Circular imports are prohibited.
2. **No Cross-Module Table Access:** A module may only query its own repository/tables.
3. **Sync vs. Async:**
   - **Sync (Service Interface):** Used for read-time validation or immediate state queries (e.g., `enrollments` checking `courses`).
   - **Async (Domain Event):** Used for side effects and cross-domain reactions (e.g., `PaymentSucceeded` → `enrollments` & `notifications`).

---

## Module Matrix

| Module | Release | Synchronous Dependencies (Service Calls) | Subscribed Events (Async) | Emitted Events |
|---|---|---|---|---|
| `administration` | R1 | *(Foundation)* | `*` (Audit listeners) | `ConfigUpdated`, `FeatureFlagToggled` |
| `identity` | R1 | `administration` | — | `UserRegistered`, `ConsentGranted`, `SessionRevoked` |
| `users` | R1 | `identity`, `administration` | `UserRegistered` | `UserUpdated`, `UserDeactivated` |
| `students` | R1 | `users`, `academics` | `UserRegistered`, `ConsentGranted` | `StudentProfileCreated`, `GuardianLinked` |
| `parents` | R1 | `users` | `UserRegistered` | `ParentProfileCreated` |
| `tutors` | R1 | `users`, `academics` | `UserRegistered` | `TutorVerified`, `TutorAvailabilityUpdated` |
| `academics` | R1 | `administration` | — | `AcademicVersionPublished`, `ConceptCreated` |
| `curricula` | R1 | `academics` | `AcademicVersionPublished` | `CurriculumPublished`, `TopicUpdated` |
| `content` | R1 | `curricula`, `tutors` | — | `ContentUploaded`, `ContentTranscoded` |
| `courses` | R1 | `curricula`, `tutors`, `content` | `CurriculumPublished` | `CoursePublished`, `BatchCreated` |
| `enrollments` | R1 | `courses`, `students` | `PaymentSucceeded`, `SubscriptionActivated` | `StudentEnrolled`, `EnrollmentExpired` |
| `learning` | R1 | `enrollments`, `courses`, `content` | `StudentEnrolled` | `LessonCompleted`, `ProgressUpdated` |
| `live-classes` | R2 | `courses`, `enrollments`, `tutors` | `StudentEnrolled` | `LiveClassScheduled`, `LiveClassStarted`, `RecordingReady` |
| `question-bank` | R2 | `curricula`, `academics` | — | `QuestionApproved` |
| `assignments` | R2 | `courses`, `enrollments`, `content` | — | `AssignmentAssigned`, `SubmissionReceived` |
| `examinations` | R2 | `courses`, `question-bank`, `enrollments` | — | `ExamScheduled`, `ExamSubmitted` |
| `assessments` | R2 | `assignments`, `examinations`, `question-bank` | `SubmissionReceived`, `ExamSubmitted` | `SubmissionGraded`, `ExamEvaluated` |
| `ai-engine` *(FastAPI)* | R2 | Called via `ai-gateway` (uses `curricula`, `learning`, `question-bank`) | `LessonCompleted`, `ExamEvaluated` | `AdaptivePathUpdated`, `AIUsageRecorded` |
| `payments` | R3 | `users`, `administration` | — | `PaymentSucceeded`, `PaymentFailed`, `RefundIssued` |
| `subscriptions` | R3 | `users`, `payments`, `administration` | `PaymentSucceeded` | `SubscriptionActivated`, `SubscriptionRenewed`, `SubscriptionCancelled` |
| `notifications` | R1 | `users`, `administration` | `UserRegistered`, `LiveClassScheduled`, `PaymentSucceeded`, `AssignmentAssigned`, `TicketCreated` | `NotificationDispatched` |
| `analytics` | R2/R3 | *(Read-only / Event-driven)* | `LessonCompleted`, `ExamEvaluated`, `LiveClassStarted`, `PaymentSucceeded` | `ReportGenerated` |
| `support` | R1/R3 | `users`, `enrollments`, `payments` | — | `TicketCreated`, `TicketResolved` |


---

## Module Ownership, Entities, APIs, Security & Testing Matrix (EDU-006 Section 2F)

| Module | Owner | Core Responsibilities | Primary DB Entities | Primary APIs (`/api/v1/...`) | External Integrations | Security Requirements | Testing Requirements |
|---|---|---|---|---|---|---|---|
| `identity` | IAM Lead | Auth, JWT/Refresh, OTP, MFA, OAuth | `users`, `user_sessions`, `user_devices`, `authentication_providers`, `password_reset_tokens`, `email_verifications`, `otp_verifications`, `security_events` | `/auth/*`, `/sessions/*` | OAuth/OIDC, SMS/Email OTP | Argon2id, Redis rate limit, token rotation | Auth e2e, brute-force, token reuse revocation |
| `users` | IAM Lead | User profiles, preferences, lifecycle | `user_profiles`, `roles`, `permissions`, `role_permissions`, `user_roles` | `/users/*`, `/roles/*` | — | RBAC/ABAC, PII masking | Multi-role unit & RBAC guard tests |
| `students` | Core Lead | Student profiles, academic enrollments, goals | `students`, `student_academic_profiles`, `student_enrollments`, `student_goals`, `student_preferences`, `student_learning_progress` | `/students/*` | — | `isSelf`, `isVerifiedGuardian`, RLS | Student isolation & RLS tests |
| `parents` | Core Lead | Guardian profiles, child links, COPPA consents | `parents`, `parent_student_relationships`, `parent_consents`, `parent_notifications` | `/parents/*`, `/consents/*` | — | Verifiable Parental Consent, strict family boundary | Unlinked child rejection (`403`) |
| `tutors` | Marketplace Lead | Tutor onboarding, KYC, subjects, availability | `tutors`, `tutor_qualifications`, `tutor_experience`, `tutor_subjects`, `tutor_availability`, `tutor_verifications`, `tutor_reviews`, `tutor_payout_profiles` | `/tutors/*` | KYC / Verification (future) | Verification gate before publishing | Tutor scoping & verification workflow tests |
| `academics` | Academic Lead | Verticals, systems, levels, prerequisites | `education_verticals`, `education_systems`, `subject_categories`, `subjects`, `academic_prerequisites` | `/academics/*` | — | Academic Manager RBAC | Dual-vertical (School/Prof) tests |
| `curricula` | Academic Lead | Versioned curricula, chapters, topics, LOs | `curricula`, `curriculum_versions`, `education_levels`, `grades`, `curriculum_subjects`, `chapters`, `topics`, `subtopics`, `learning_objectives` | `/curricula/*` | — | Immutable published versions | Versioning & DAG prerequisite tests |
| `content` | Media Lead | S3 asset metadata, versions, translations | `content_assets`, `content_categories`, `content_versions`, `content_access_permissions`, `content_translations` | `/content/*` | AWS S3, CloudFront | Pre-signed URLs, MIME/size checks, malware scan | Upload validation & signed URL expiry tests |
| `courses` | Learning Lead | Courses, modules, lessons, learning paths | `courses`, `course_categories`, `course_subjects`, `course_curricula`, `course_modules`, `lessons`, `lesson_resources`, `learning_paths`, `learning_path_items` | `/courses/*`, `/lessons/*` | — | Tutor ownership / Admin approval | Catalog & curriculum mapping tests |
| `enrollments` | Learning Lead | Course enrollments & seat allocation | `course_enrollments` | `/enrollments/*` | — | Enrollment source verification, RLS | Duplicate & institutional seat tests |
| `learning` | Learning Lead | Lesson progress & study tracking | `lesson_progress` | `/learning/*` | — | `isEnrolledStudent` | Progress rollup & idempotency tests |
| `live-classes` | Live Lead | Scheduling, join tokens, attendance, recordings | `live_classes`, `live_class_schedules`, `live_class_participants`, `live_class_attendance`, `live_class_recordings`, `live_class_resources` | `/live-classes/*`, WS `/ws/live` | `IVideoProviderAdapter`, S3 | Role-scoped join tokens, RLS | Mock video adapter & attendance webhook tests |
| `question-bank` | Assessment Lead | Questions, options, tags, immutable versions | `question_banks`, `questions`, `question_versions`, `question_options`, `question_tags` | `/question-bank/*` | — | Academic Manager approval | Question versioning immutability tests |
| `assignments` | Assessment Lead | Homework, submissions, rubric grading | `assignments`, `assignment_questions`, `assignment_submissions`, `submission_attachments`, `assignment_evaluations`, `tutor_feedback` | `/assignments/*` | AWS S3 | `isAssignedTutor`, `isEnrolledStudent`, RLS | Submission & grading isolation tests |
| `examinations` | Assessment Lead | Timed exams, sections, attempts, responses | `examinations`, `examination_sections`, `examination_questions`, `examination_attempts`, `examination_responses`, `examination_results` | `/examinations/*`, WS `/ws/exam` | — | Timer enforcement, attempt limits, RLS | Attempt state machine & concurrency tests |
| `assessments` | Assessment Lead | Formative/summative scores, outcomes, reports | `assessments`, `assessment_attempts`, `assessment_scores`, `learning_outcomes`, `student_skill_progress`, `performance_reports` | `/assessments/*` | — | `isSelf`, `isVerifiedGuardian`, RLS | Scoring & outcome aggregation tests |
| `ai-engine` | AI Lead | AI Teacher, Math Solver, Question Gen, Advisor | `ai_sessions`, `ai_messages`, `ai_requests`, `ai_usage_records`, `ai_feedback`, `ai_recommendations`, `ai_generated_questions`, `ai_answer_verifications` | Internal `/ai/*` | `IAIProviderAdapter`, STT | PII redaction, age-band safety, token quotas | Safety red-team, SymPy math & contract tests |
| `payments` | Finance Lead | Checkout intents, webhooks, refunds, ledger | `products`, `pricing_plans`, `discount_coupons`, `invoices`, `payments`, `payment_transactions`, `refunds`, `payment_webhook_events`, `tutor_payouts`, `financial_ledger_entries` | `/payments/*`, `/invoices/*`, `/webhooks/payments/*` | `IPaymentProviderAdapter` (Razorpay/Stripe) | PCI scope reduction, HMAC webhooks, idempotency, immutable ledger | Ledger double-entry & webhook replay tests |
| `subscriptions` | Finance Lead | Recurring plans, entitlements, renewals | `subscriptions`, `subscription_items` | `/subscriptions/*` | `payments` | Entitlement checks, Finance Admin RBAC | Renewal, cancellation & entitlement tests |
| `notifications` | Platform Lead | Multi-channel templates, inbox, delivery logs | `notification_templates`, `notifications`, `notification_preferences`, `notification_delivery_logs` | `/notifications/*`, WS `/ws/notif` | SES, SMS, FCM/APNs | User opt-in preferences, no PII in push body | Template rendering & retry/DLQ tests |
| `analytics` | Data Lead | Read-only event projections & dashboards | Event projections / `performance_reports` | `/analytics/*` | — | Aggregated/scoped by role & `institution_id` | Projection accuracy & tenant isolation tests |
| `support` | Ops Lead | Support tickets & conversation threads | `support_tickets`, `support_messages` | `/support/*` | — | Ticket ownership, internal notes hidden from users | Access control & SLA state tests |
| `administration` | Platform Lead | Country/currency configs, settings, audit logs | `countries`, `regions`, `time_zones`, `currencies`, `languages`, `system_settings`, `institutions`, `institution_branches`, `institution_settings`, `institution_members`, `institution_roles`, `audit_logs` | `/admin/*`, `/config/*` | — | Super Admin / MFA, immutable `audit_logs` | Config lookup & audit immutability tests |
