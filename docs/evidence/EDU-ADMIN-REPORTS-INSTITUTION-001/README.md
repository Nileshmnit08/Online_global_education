# EDU-ADMIN-REPORTS-INSTITUTION-001 — Institution Architecture & Security Audit

## 1. Pre-Sprint Standards Check

- `CLAUDE.md`, `docs/engineering/EDU-ENGINEERING-STANDARD-001.md`, and `docs/engineering/EDU-ENGINEERING-QA-002.md` are **missing** from the repository.
- Authoritative existing standards located: `docs/architecture/technical-standards.md` and `docs/adr/0002-api-communication-standards.md`.
- Git state at audit time: Branch `main`, latest commit `0db85a6`; all uncommitted working-tree changes (`ADMIN-USERS-002`, etc.) preserved untouched.

## 2. Database & Schema Audit (`services/api/prisma/schema.prisma`)

1. **No `Institution` Model Exists:**
   - There is no `Institution` table (`name`, `code`, `type`, `status`, `logoUrl`, etc.) in `services/api/prisma/schema.prisma`.
   - `institutionId` (`String? @db.Uuid`) exists only as an unreferenced UUID column on 14 tables (`UserRole`, `StudentProfile`, `TeacherProfile`, `AcademicCalendar`, `AcademicClass`, `StudentEnrolment`, `EnrolmentRequest`, `AcademicGroup`, `LearningResource`, `ContentAccessRule`, `Assignment`, `QuestionBank`, `Examination`, `AnalyticsStudentSnapshot`).
2. **Admin & Role Scoping:**
   - `UserRole` (lines 120–136) has `scopeType` (`RoleScopeType`: `PLATFORM`, `INSTITUTION`, etc.), `institutionId`, `organisationId`, and `status`.
   - `AdminProfile` (lines 271–284) has `organisationId` and `administrativeScope` (`PLATFORM`), not an `institutionId` or `InstitutionAdmin` membership table.
3. **Active/Inactive/Archived Institutions:**
   - Cannot be queried or enforced because no `Institution` model exists.

## 3. Backend & Security Audit (`services/api/src/modules/learning-analytics/`)

- **Missing Institution List Endpoint:** No `GET /api/v1/admin/institutions` endpoint exists anywhere in `services/api/src/`.
- **Existing Institution Report Endpoint:** `LearningAnalyticsController` (`@Controller('api/v1/analytics')`) exposes:
  - `GET /api/v1/analytics/admin/institutions/:institutionId/overview` (`@Roles('INSTITUTION_ADMIN', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN')`)
  - `POST /api/v1/analytics/recalculate`
- **CRITICAL TENANT-ISOLATION FINDING (`learning-analytics.repository.ts` lines 465–471 & `learning-analytics.service.ts` lines 430–435):**
  - `LearningAnalyticsRepository.getUserInstitutionIds(userId)` queries `this.prisma.studentProfile.findUnique({ where: { userId } })` instead of `UserRole` (`user_roles` with `scopeType = 'INSTITUTION'`).
  - Administrators (`INSTITUTION_ADMIN`, `ACADEMIC_MANAGER`) typically have no `StudentProfile`, so `getUserInstitutionIds()` returns `[]`.
  - `getAdminInstitutionOverview` checks `if (userInstitutions.length > 0 && !userInstitutions.includes(institutionId))` — which **fails open** when `userInstitutions` is empty, allowing an `INSTITUTION_ADMIN` or `ACADEMIC_MANAGER` to query any `institutionId`!

## 4. Frontend Audit

- `apps/web/src/app/admin/[section]/page.tsx` (lines 68–82) renders `Reports` with a manual `Institution ID` text field and `<Unavailable title="Choose an institution">Reports are per institution and the API has no institution list yet.</Unavailable>`.
- `apps/admin-web/src/components/analytics/AdminAnalyticsDashboard.tsx` consumes `GET /api/v1/analytics/admin/institutions/:institutionId/overview` and `POST /api/v1/analytics/recalculate`.

## 5. Proposed Smallest Safe Schema & API Changes (Requires Approval)

### Proposed Prisma Schema (Additive, Backward-Compatible)
```prisma
enum InstitutionStatus {
  ACTIVE
  INACTIVE
  ARCHIVED
}

model Institution {
  id        String            @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  name      String            @db.VarChar(200)
  code      String            @unique @db.VarChar(64)
  type      String            @default("ACADEMY") @db.VarChar(64)
  status    InstitutionStatus @default(ACTIVE)
  logoUrl   String?           @map("logo_url") @db.VarChar(512)
  createdAt DateTime          @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt DateTime          @updatedAt @map("updated_at") @db.Timestamptz(6)

  @@index([status, name])
  @@map("institutions")
}
```
- **Rollback:** `DROP TABLE IF EXISTS institutions; DROP TYPE IF EXISTS "InstitutionStatus";`
- **Security Fix Required Alongside Migration:**
  1. Update `LearningAnalyticsRepository.getUserInstitutionIds(userId)` to query `user_roles` (`status = 'ACTIVE'`, `scopeType = 'INSTITUTION'`, `institutionId IS NOT NULL`).
  2. Fail **closed** in `getAdminInstitutionOverview` and `recalculateAnalytics`: if actor is not `SUPER_ADMIN` / `PLATFORM_ADMIN` and `!userInstitutions.includes(institutionId)`, throw `ForbiddenException`.
  3. Implement `GET /api/v1/admin/institutions` (`search`, `page`, `limit`, `status`) returning all active/matching institutions for `SUPER_ADMIN`/`PLATFORM_ADMIN` and only `id IN userInstitutions` for scoped admins.
