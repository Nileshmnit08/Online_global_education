# Online Global Education — Security Audit

> Audit covers `services/api/src/` and `apps/web/src/` as of commit `62e5446`. No secrets, tokens, or credentials are included.

---

## 1. Confirmed Security Weaknesses

### Medium Severity
1. **Self-Attested Malware Scan on Content Uploads**
   - **Location:** `services/api/src/modules/learning-content/learning-content.service.ts:681-697`
   - **Finding:** `completeResourceUpload()` accepts `dto.scanStatus ?? 'CLEAN'` and `dto.checksumSha256` directly from the client without verifying object existence in storage or executing a server-side malware scan.
   - **Remediation:** Verify object presence via storage adapter metadata and enforce server-side/async scan status before marking resources `CLEAN`/`READY`.
2. **Untrusted `x-institution-id` Header for Tenant Scoping**
   - **Locations:** `services/api/src/modules/enrolments/enrolment.service.ts:50-56,181-182`, `services/api/src/modules/academic/groups/groups.service.ts:405-410`, `services/api/src/modules/academic/calendar/admin-calendar.controller.ts:53,92,130`, `services/api/src/modules/authorization/policy.guard.ts:39`
   - **Finding:** `actorInstitutionId` is read from the client-supplied `x-institution-id` HTTP header without verifying in the database that an `INSTITUTION_ADMIN` or `ACADEMIC_MANAGER` belongs to that institution (unlike `LearningContentService` and `LearningAnalyticsService`, which call `getUserInstitutionIds`).
   - **Remediation:** Resolve/validate `actorInstitutionId` against DB role scope (`user_roles.institution_id`) before enforcing institution scoping.

### Low / Latent Severity
3. **`PolicyGuard` Missing Context Fields for Student/Parent Policies**
   - **Location:** `services/api/src/modules/authorization/policy.guard.ts:34-46` vs `resource-policy.evaluator.ts:38-62`
   - **Finding:** `PolicyGuard` does not populate `linkedStudentIds` or `assignedStudentIds`. Currently only `@RequirePolicy('SELF_OR_ADMIN')` is used in controllers, so no bypass occurs, but future `@RequirePolicy('PARENT_LINKED_CHILD' | 'TUTOR_ASSIGNED_STUDENT')` usage would fail-closed.
4. **Hardcoded JWT Fallback Secret & In-Memory Throttler**
   - **Locations:** `services/api/src/modules/identity/strategies/jwt.strategy.ts:28`, `identity.service.ts:53-63`, `app.module.ts:39-47`, `main.ts`
   - **Finding:** `JwtStrategy`/`IdentityService` fall back to `'dev-access-secret-change-me'` / `'dev-refresh-secret-change-me'` if env vars are missing; `ThrottlerModule` uses an in-memory store (per serverless instance) and `main.ts` does not enable `trust proxy`.
5. **External Meeting Link Sharing Risk**
   - **Location:** `services/api/src/modules/classes/classes.service.ts:464-534`
   - **Finding:** While `meetingUrl` is gated to the booked student inside the join window, an external URL pasted by a tutor can be copied/reused outside the platform until a real video SDK with per-user expiring tokens (e.g., LiveKit) is integrated.

---

## 2. Verified Security Controls

- **Authentication & Sessions:** Argon2id password hashing; short-lived access JWT + rotating refresh JWT in `httpOnly` cookie (`edu_refresh_token`); refresh reuse detection; `securityVersion` (`sv`) check in `JwtStrategy`.
- **Admin Privilege Escalation Prevention:** `RegisterDto` restricts self-registration to `STUDENT`, `PARENT`, `TUTOR`; `AccountAdminController` and `AuthorizationController` require `user.manage`/`role.manage` and block non-`SUPER_ADMIN` targeting of `SUPER_ADMIN` or self-status changes.
- **SQL & RLS Defense:** Parameterized Prisma queries; RLS enabled on `0001` tenant tables and table-owner-only RLS on `0031`, `0033`, `0034`.
- **Upload Validation:** `MockStorageAdapter` checks magic bytes (JPEG/PNG/WebP/PDF); `PrivateObjectStorageAdapter` blocks dangerous extensions (`.exe`, `.svg`, `.html`, `.js`, `.php`); `TutorsService.uploadDocument` blocks `http://`, `https://`, and `/public/` paths.
