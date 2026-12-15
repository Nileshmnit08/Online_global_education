# Online Global Education — Next Development Roadmap

> Prioritized sequence of micro-sprints based on verified blockers, security findings, and incomplete modules.

---

## Priority 0 — Production & Security Stabilization

1. **EDU-DEPLOY-010: Production Pooler, Migrations `0030`–`0034` & Live Smoke Gate**
   - Ensure `DATABASE_URL` in Vercel (`online-global-education-api`) uses `:6543?pgbouncer=true&connection_limit=1` (and optionally normalize pooler URLs defensively in `PrismaService`).
   - Verify migrations `0030_student_foreign_keys.sql` through `0034_notification_security.sql` are applied on Supabase, ensure `API_URL` on `online-global-education-web` points to `https://online-global-education-api.vercel.app`, and verify `/api/v1/health`, `/api/v1/courses/catalogue`, and login/register end-to-end.
2. **EDU-SEC-032: Institution Header Validation & Upload Scan Hardening**
   - Replace client-trusted `x-institution-id` in `EnrolmentService`, `GroupsService`, `AdminCalendarController`, and `PolicyGuard` with DB-verified institution memberships (`getUserInstitutionIds`).
   - Remove client-attested `scanStatus: 'CLEAN'` trust in `LearningContentService.completeResourceUpload` until real storage + scanning is wired.
   - Fail fast in production if `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` use dev fallbacks, and configure `trust proxy` + Redis-backed throttling if needed.

---

## Priority 1 — Core Infrastructure Integrations

3. **EDU-STORAGE-001: Real Object Storage Provider (Supabase Storage / S3)**
   - Replace `MockStorageAdapter` and placeholder `PrivateObjectStorageAdapter` URLs with a real signed-URL storage provider so profile photos, course materials, and student assignment uploads (`completeAssignmentUpload`) work end-to-end.
4. **EDU-NOTIFY-001: Real Email & Push Delivery Providers**
   - Replace `MockEmailAdapter`, `MockSmsAdapter`, `UnconfiguredEmailProvider`, and `UnconfiguredPushProvider` with configured transactional email/SMS/push adapters and wire the Vercel Cron / job trigger for `/api/v1/internal/notification-job`.

---

## Priority 2 — Virtual Classroom & Parent/Analytics Completion

5. **EDU-WEB-033: Virtual Classroom Video & Audio Integration**
   - Implement LiveKit Cloud (recommended in `docs/EDU-WEB-033-VIDEO-PROVIDER-COMPARISON.md`) with migration `0035_live_sessions.sql` (`STARTED` lifecycle, attendance tracking, short-lived per-user join tokens), replacing `LiveClassesSoon` across Student, Tutor, and Admin portals.
6. **EDU-WEB-038: Parent Examinations & Academic Reports**
   - Implement backend endpoints and UI for `/parent/examinations` and `/parent/reports` (replacing current `<Unavailable />` / `<ComingSoon />` placeholders) gated by `VIEW_RESULTS` / `VIEW_LEARNING_PROGRESS`.

---

## Priority 3 — Schema Hygiene, International Catalogue & Institutions

7. **EDU-DB-005: Prisma Schema Relation & Index Reconciliation**
   - Add missing `@relation`s and `@@index`/`@@unique` constraints in `schema.prisma` (`UserRole`, `StudentCourseEnrolment`, `TutorSubjectExpertise`, `LiveClass`, `LiveClassParticipant`, `ExaminationAttempt`, `Certificate`) to match SQL migrations without altering tables.
8. **EDU-CATALOG-001: International Course Catalogue & Curriculum Offerings**
   - Design and migrate `course_offerings` / country-curriculum-grade mappings and publish the 24-course international catalogue with country/curriculum filters.
9. **EDU-INST-001: School / Institution Portal (Release 3)**
   - Implement institution CRUD/API endpoints, `/admin/institutions`, and `/institution/*` portal with verified `INSTITUTION_ADMIN` tenant isolation.
10. **EDU-FIN-001: Tutor Earnings, Payments & Subscriptions**
    - Implement payment/subscription checkout, tutor payout ledger, and `/tutor/earnings`.
