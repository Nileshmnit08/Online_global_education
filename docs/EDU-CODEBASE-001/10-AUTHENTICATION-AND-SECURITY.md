# 10 — Authentication & Security Audit

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Authentication Flow

- **Password Hashing:** `argon2` (`^0.41.1`) in `services/api/src/modules/identity/`.
- **JWT Strategy (`services/api/src/modules/identity/strategies/jwt.strategy.ts`):**
  - Short-lived `access` JWT held **in memory only** on `apps/web` (`src/lib/api.ts`).
  - Long-lived `refresh` token stored in an **HttpOnly cookie** (`credentials: 'same-origin'` via Next.js `/api/v1/:path*` rewrite).
  - Refresh calls in `apps/web` are serialized with `navigator.locks.request('edu-token-refresh', ...)` to prevent concurrent rotation failures.
  - `JwtStrategy.validate` checks: `payload.type === 'access'`, active `UserSession` (`!revokedAt && expiresAt >= now`), `user.accountStatus === 'ACTIVE'`, and `payload.sv === user.securityVersion`.
- **Login Lockout:** `IdentityService` enforces in-memory login lockout (5 failures / 15 min window → 15 min lockout, capped at 10,000 tracked keys).

---

## 2. Confirmed Security Findings

| Severity | Finding | Location | Evidence / Impact |
|---|---|---|---|
| **HIGH (Confirmed)** | **Hardcoded JWT Fallback Secrets** | `services/api/src/modules/identity/strategies/jwt.strategy.ts`, `identity.service.ts` | Falls back to `'dev-access-secret-change-me'` / `'dev-refresh-secret-change-me'` if `JWT_ACCESS_SECRET` or `JWT_REFRESH_SECRET` env vars are unset. |
| **HIGH (Confirmed)** | **Client-Spoofable `x-institution-id` Header** | `services/api/src/modules/authorization/policy.guard.ts`, `admin-calendar.controller.ts`, `groups.controller.ts`, `admin-groups.controller.ts`, `enrolment.controller.ts`, `admin-enrolment.controller.ts` | `actorInstitutionId` is read from `request.headers['x-institution-id']` instead of a server-side user/institution binding. |
| **HIGH (Confirmed)** | **Incomplete `PolicyGuard` Context** | `services/api/src/modules/authorization/policy.guard.ts` | Never populates `linkedStudentIds` or `assignedStudentIds`; `@RequirePolicy('PARENT_LINKED_CHILD')` / `'TUTOR_ASSIGNED_STUDENT'` would fail closed if applied. |
| **HIGH (Confirmed)** | **Client-Trusted `scanStatus` on Content Upload** | `services/api/src/modules/learning-content/learning-content.service.ts:735-745` | `completeResourceUpload` accepts `dto.scanStatus` from the client and defaults to `'CLEAN'`, marking resources `READY` without an actual malware scan. |
| **MEDIUM (Confirmed)** | **Parent Invitation Enumeration & Raw Token Return** | `services/api/src/modules/parents/parents.service.ts:207-214` | `createInvitation` returns `{ dispatched: true }` when student is absent, vs `{ invitationId, expiresAt, invitationToken: rawToken }` when student exists (still protected on accept by `invitation.studentId === actorUserId`). |
| **MEDIUM (Confirmed)** | **Missing `@Roles()` on Self-Service Controllers** | `TutorAvailabilityController`, `TutorPublicProfileController`, `TutorEnquiriesInboxController`, `TutorReviewsMeController`, `EnrolmentController`, `/students/me/*` | Rely on `JwtAuthGuard` only; cross-user IDOR is blocked because IDs come from `user.userId`, but non-tutor/non-student roles can invoke these endpoints. |
| **MEDIUM (Confirmed)** | **Ephemeral `STORAGE_SIGNING_SECRET` Fallback** | `services/api/src/modules/learning-content/storage/private-object-storage.adapter.ts` | Falls back to `randomBytes(32)` if unset, invalidating signed URLs across restarts/instances. |
| **LOW (Confirmed)** | **Unbounded Base64 Upload DTO** | `services/api/src/modules/users/` (`UploadProfilePhotoDto`) | `contentBase64` lacks `@MaxLength()` decorator (`UsersModule` currently uses `MockStorageAdapter`). |

---

## 3. Verified Security Controls

- **Exam Answer Key Protection (`AssessmentsService`):** `GET /api/v1/questions/:questionId` is restricted to `TUTOR`/`TEACHER`/admin; `sanitizeAttemptForStudent` strips `awardedMarks`, `isCorrect`, `evaluatedAt`, `explanation`, and answer keys until `attempt.resultStatus === 'PUBLISHED' && new Date() > exam.endAt`.
- **Mass Assignment Protection:** Global `ValidationPipe` enforces `whitelist: true` and `forbidNonWhitelisted: true`.
- **Role Escalation Prevention:** `AuthorizationService.assertMayManageTarget` blocks non-`SUPER_ADMIN` from assigning/revoking `SUPER_ADMIN` or escalating above their own role tier.
- **Rate Limiting:** Global `ThrottlerGuard` (60/min) plus tighter `@Throttle()` on auth (`5–10/min`), `course-ai/generate` (`12/min`), and `certificates/verify` (`30/min`).
- **Parent-Child Isolation:** `ParentsService`, `ParentMonitoringService`, and `Parent*Controller`s enforce `ACTIVE` `StudentGuardianRelationship` and granular `GuardianPermissionCode` checks server-side.
