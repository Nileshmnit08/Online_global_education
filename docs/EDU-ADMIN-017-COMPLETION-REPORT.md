# EDU-ADMIN-017 Completion Report — Admin Portal Production Readiness & Critical Defect Remediation

**Project:** Online Global Education  
**Branch:** `main`  
**Sprint:** EDU-ADMIN-017 (Stabilization and Defect Remediation)

---

## 1. Defect Register

Full defect register recorded in `docs/EDU-ADMIN-017-DEFECT-REGISTER.md` (10 historical baseline defects verified resolved + 1 newly audited P1 defect `DEF-001` fixed + 2 environment/schema-blocked items `DEF-002`, `DEF-003`).

---

## 2. Verified Root Causes

- **DEF-001 (P1):** `AssessmentsService.publishExamination` updated `status` to `'PUBLISHED'` without guarding against terminal examination states (`CANCELLED`, `CLOSED`, `RESULTS_PUBLISHED`).
- **Historical Defects (HIST-01 through HIST-10):** Verified already remediated in `AssignmentsService`, `AssignmentsRepository`, `AssessmentsService`, `AdminAssignmentsService`, and covered by `academic-integrity.db.spec.ts`, `assignments.integration.spec.ts`, `student-exposure.spec.ts`, `tutor-scope.spec.ts`, `tutor-assignments.spec.ts`, and `admin-assignments.spec.ts`.

---

## 3. Defects Fixed

- **DEF-001 (`PASS` — Fixed & Regression Tested):** `AssessmentsService.publishExamination` now throws `BadRequestException` when `exam.status` is `'CANCELLED'`, `'CLOSED'`, or `'RESULTS_PUBLISHED'`. Added regression test in `services/api/src/modules/admin-examinations/tests/admin-examinations.spec.ts`.

---

## 4. Files Modified

- `services/api/src/modules/assessments/assessments.service.ts` (added terminal-state guard in `publishExamination`)
- `services/api/src/modules/admin-examinations/tests/admin-examinations.spec.ts` (added `DEF-001` regression test)
- `docs/EDU-ADMIN-017-DEFECT-REGISTER.md` (created)
- `docs/EDU-ADMIN-017-COMPLETION-REPORT.md` (created)

---

## 5. APIs Changed

- `POST /api/v1/examinations/:examId/publish` and `POST /api/v1/admin/examinations/:id/publish`: now return `400 Bad Request` instead of re-publishing `CANCELLED`, `CLOSED`, or `RESULTS_PUBLISHED` examinations.

---

## 6. Database Changes

- **None.** No destructive migrations or schema modifications performed.

---

## 7. Security Findings

| Check | Status | Notes |
| --- | --- | --- |
| Server-side RBAC & deny-by-default | **PASS** | Global guards (`ThrottlerGuard -> JwtAuthGuard -> RolesGuard -> PermissionGuard -> PolicyGuard`) enforced across all Admin modules. |
| Super Admin & Last Super Admin protection | **PASS** | `AccountAdminService` and `RoleService` block self-escalation, `SUPER_ADMIN` permission edits, and deactivation/downgrade of the last active `SUPER_ADMIN`. |
| Answer-key & marking-guidance privacy | **PASS** | `student-exposure.spec.ts` and `admin-assignments.spec.ts` verify student/read-only APIs never expose answer keys or `privateNotes`. |
| Audit log & secret hygiene | **PASS** | `refreshTokenHash` and secrets excluded from API responses and audit logs; `AuthorizationAuditLog` is immutable. |

---

## 8. Memory & Resource Findings

- **Status:** **PASS** — `useApi` (`@tanstack/react-query`) cancels obsolete/unmounted requests via `AbortSignal`; `AdminAcademicReportsDashboard` revokes blob URLs via `URL.revokeObjectURL`; `PermissionService` bounds cache size (`MAX_PERMISSION_CACHE_ENTRIES = 5000`, 60s TTL).

---

## 9. Performance Findings

- **Status:** **PASS** — Server-side `skip`/`take` pagination and batch `in`/`groupBy` queries used across all Admin directories and analytics endpoints.

---

## 10. Reliability Findings

- **Status:** **PASS** — Atomic state transitions in `AssignmentsService.submitSubmission`, `AssessmentsService.publishAttemptResult`, and `AssessmentsService.publishExamination` prevent duplicate submissions, premature result release, and re-publishing cancelled/closed exams.

---

## 11. Test Commands and Actual Results

- **Targeted Backend Regression Suite (`services/api`):**
  - Command: `npx.cmd jest --passWithNoTests src/modules/admin-examinations src/modules/assessments src/modules/admin-assignments src/modules/admin-academic-reports src/modules/admin-communications src/modules/admin-settings`
  - Result: **PASS** — `Test Suites: 9 passed, 9 total`; `Tests: 48 passed, 48 total`.
- **Frontend TypeScript Check (`apps/web`):**
  - Command: `npm.cmd run typecheck` (`tsc --noEmit`)
  - Result: **PASS** (exit code 0).
- **Frontend Vitest Suite (`apps/web`):**
  - Command: `npm.cmd test` (`vitest run`)
  - Result: **PASS** — `Test Files 45 passed | 1 skipped (46)`; `Tests 450 passed | 2 skipped (452)` (`apiUrl.live.test.ts` skipped).

---

## 12. Build Results

- **Backend Production Build (`services/api`):** `npm.cmd run build` (`prisma generate && nest build`) — **PASS** (exit code 0).
- **Frontend Production Build (`apps/web`):** `npm.cmd run build` (`next build`) — **PASS** (exit code 0; 105 static pages generated).

---

## 13. Browser Verification

- **Status:** **NOT TESTED** against a live database/API in this environment (no local PostgreSQL server running).

---

## 14. Remaining Defects

- **DEF-002 (P2 — Environment):** `src/database/tests/database.module.spec.ts` and 31 `.db.spec.ts` suites require a live PostgreSQL server.
- **DEF-003 (P2 — Blocked Features):** `EDU-ADMIN-009` (Attendance) and `EDU-ADMIN-014` (Support Tickets) remain `BLOCKED` pending approved Prisma schema models.

---

## 15. Recommended Backlog

1. Provision PostgreSQL in CI/staging to execute `.db.spec.ts`, `database.module.spec.ts`, and full multi-role Playwright browser E2E tests.
2. Provision approved Prisma schemas for Attendance (`EDU-ADMIN-009`) and Support Tickets (`EDU-ADMIN-014`).

---

## 16. Git Status

- Branch `main` preserves all uncommitted work across `EDU-ADMIN-001` through `EDU-ADMIN-017` and `SMTP-CONFIG-TEMPLATE.txt`. No commits, pushes, or deployments were performed.
