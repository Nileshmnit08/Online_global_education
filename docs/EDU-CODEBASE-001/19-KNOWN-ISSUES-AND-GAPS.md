# 19 — Known Issues & Gaps

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Missing Mandatory Engineering Governance Docs
- `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` — **MISSING**
- `docs/engineering/EDU-ENGINEERING-QA-002.md` — **MISSING**

## 2. Security & Authorization Gaps (Confirmed)
1. **Hardcoded JWT Fallback Secrets** (`JwtStrategy`, `IdentityService`) when `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` are unset.
2. **Client-Spoofable `x-institution-id` Header** (`PolicyGuard`, `AdminCalendarController`, `GroupsController`, `AdminGroupsController`, `EnrolmentController`, `AdminEnrolmentController`).
3. **`PolicyGuard` Missing Relationship Context** (`linkedStudentIds`, `assignedStudentIds` never populated).
4. **Client-Trusted `scanStatus`** in `LearningContentService.completeResourceUpload` (defaults to `'CLEAN'` without malware scanning).
5. **Parent Invitation Enumeration & Raw Token Return** (`ParentsService.createInvitation`).
6. **Missing `@Roles()` Decorators** on several `/tutors/me/*`, `/students/me/*`, and `EnrolmentController` endpoints.
7. **Ephemeral `STORAGE_SIGNING_SECRET` Fallback** (`PrivateObjectStorageAdapter`).

## 3. Database & Schema Gaps
1. **0 Prisma Migrations** (`services/api/prisma/migrations/` absent); 37 raw SQL migrations in `infra/database/migrations/` (with `0030_student_foreign_keys.sql` marked not applied to hosted DBs, and `0036_perf002_foreign_key_indexes.PROPOSED.sql` still unapplied).
2. **24 Orphaned Models & 219 Unconstrained `*Id` Fields** in `schema.prisma`.
3. **85 Missing FK Indexes** in `schema.prisma`.
4. **Duplicate/Overlapping Models:** `TutorProfile` vs `TeacherProfile`, `AcademicUnit` vs `CourseChapter` vs `CourseModule`, `TutorServiceReview` vs `TutorReview`.

## 4. Functional & Integration Gaps
1. **Payments & Subscriptions:** **NOT IMPLEMENTED** (`/tutor/earnings` shows `<ComingSoon>`).
2. **Built-in Video / WebRTC:** **NOT IMPLEMENTED** (`LiveClassesHub` uses external meeting URLs).
3. **Production S3 Storage, Real SMS, FCM Push, Monitoring (OTel/Sentry), and FastAPI `ai-engine`:** **NOT IMPLEMENTED / MOCK ONLY**.
4. **Placeholder / Dead Frontend Routes:** `/privacy`, `/terms`, `/parent/examinations`, `/admin/institutions`, `/admin/support`, `/student/[section]`, and `/admin/reports` (requires manual `institutionId`).
5. **Tutor Exam Creation UI:** No dedicated `/tutor/examinations/new` page in `apps/web` (backend `AssessmentsController` exists).
6. **CI/CD Gaps:** `ci-backend.yml` only runs SQL migrations `0001`–`0002` (not `0003`–`0038`); `deploy.yml` has `echo` placeholders; `Dockerfile.api` uses `pnpm` while repo uses `npm` lockfiles.
