# 18 — Module Dependency Matrix (Validated Against Actual Imports)

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

> **Note:** `DatabaseModule` and `ConfigModule` are `@Global()` in `AppModule`, so all modules have implicit access to `PrismaService` and `ConfigService`.

| Module | Actual Module Imports (`*.module.ts`) | Exported & Consumed By |
|---|---|---|
| `identity` | `ConfigModule`, `PassportModule`, `JwtModule`, `forwardRef(VerificationModule)`, `forwardRef(PasswordRecoveryModule)` | `users`, `students`, `parents`, `tutors`, `academic`, `enrolments`, `notifications` |
| `authorization` | None | `users`, `account-admin`, `academic`, `enrolments`, `notifications`, `students`, `parents`, `tutors`, `attendance`, `admin-*` (8 modules) |
| `users` | `ConfigModule`, `IdentityModule`, `AuthorizationModule` | `account-admin`, `students`, `parents` |
| `academic` | `IdentityModule`, `AuthorizationModule` | `course-admin`, `enrolments`, `notifications`, `students`, `parents`, `tutors` |
| `enrolments` | `IdentityModule`, `AuthorizationModule`, `AcademicModule` | `notifications`, `students`, `parents` |
| `learning-content` | None | `learning-delivery`, `assignments`, `assessments`, `parents` |
| `learning-delivery` | `LearningContentModule` | `learning-analytics` |
| `assignments` | `LearningContentModule` | `parents` |
| `assessments` | `LearningContentModule` | `admin-examinations` |
| `notifications` | `IdentityModule`, `AuthorizationModule`, `AcademicModule`, `EnrolmentModule` | `tutors`, `classes`, `admin-communications` |
| `parents` | `IdentityModule`, `AuthorizationModule`, `UsersModule`, `AcademicModule`, `EnrolmentModule`, `AssignmentsModule`, `LearningContentModule` | `tutors` |
| `tutors` | `IdentityModule`, `AuthorizationModule`, `AcademicModule`, `NotificationsModule`, `ParentsModule` | `classes` |
| `students` | `IdentityModule`, `AuthorizationModule`, `UsersModule`, `AcademicModule`, `EnrolmentModule` | Leaf portal module |
| `classes` | `TutorsModule`, `NotificationsModule` | Leaf portal module |
| `attendance` | `DatabaseModule`, `AuthorizationModule` | Leaf portal module |
| `certificates`, `communications`, `course-ai`, `tutor-workspace`, `academic-oversight` | None (rely on global `PrismaService`) | Leaf modules |
| `admin-dashboard`, `admin-students`, `admin-parents`, `admin-assignments`, `admin-academic-reports`, `admin-settings` | `DatabaseModule` (+ `AuthorizationModule` except `admin-dashboard`) | Leaf admin modules |

**Comparison vs `docs/architecture/module-dependency-matrix.md`:**
- `identity` ↔ `verification` / `password-recovery` uses `forwardRef` (acceptable internal submodule cycle).
- No cross-module circular dependencies observed among the 31 modules.
- Several leaf modules (`tutor-workspace`, `academic-oversight`, `certificates`, `communications`, `admin-*`) bypass module boundaries by querying cross-domain tables directly via global `PrismaService`.
