# EDU-ADMIN-REPORTS-INSTITUTION-001 Completion Report

**Page:** `/admin/reports`  
**Status:** **BLOCKED** (Stopped per Section 13 Stop Conditions — `Institution` model does not exist in `schema.prisma`, unapproved migrations are prohibited, and `getUserInstitutionIds` fails open for institution-scoped admins)  
**Branch:** `main` (`0db85a6`, uncommitted `ADMIN-USERS-002` and pending work preserved; no code modified, no commit/push/deploy performed)

## 1. Root Cause & Security Findings

1. **Missing `Institution` Database Model:** `services/api/prisma/schema.prisma` has no `Institution` table (`name`, `code`, `type`, `status`, `logoUrl`). `institutionId` is only an unreferenced nullable UUID column on 14 tables.
2. **Missing Institution Discovery API:** No `GET /api/v1/admin/institutions` endpoint exists.
3. **Tenant-Isolation Bug in Existing Analytics Service (`learning-analytics.repository.ts:465-471` & `learning-analytics.service.ts:430-435`):** `getUserInstitutionIds(userId)` queries `studentProfile` instead of `userRole` (`scopeType = 'INSTITUTION'`), and `if (userInstitutions.length > 0 && !userInstitutions.includes(institutionId))` fails open when `userInstitutions` is empty.

## 2. Files Changed

- Created `docs/evidence/EDU-ADMIN-REPORTS-INSTITUTION-001/README.md`
- Created `docs/engineering/EDU-ADMIN-REPORTS-INSTITUTION-001-COMPLETION-REPORT.md`
- No application code, schema, or test files were modified.

## 3. Acceptance Criteria

| Requirement | Status | Notes |
|---|---|---|
| Institution list loads | **BLOCKED** | No `Institution` model or `GET /api/v1/admin/institutions` endpoint |
| Only authorized institutions shown | **BLOCKED** | Requires `UserRole`-based institution membership scoping |
| Institution search works | **BLOCKED** | Blocked on `Institution` model & API |
| Institution selection works | **BLOCKED** | Blocked on `Institution` list API |
| Selected institution context visible | **BLOCKED** | Blocked on `Institution` selection workflow |
| Reports load for selected institution | **NOT TESTED** | `GET /api/v1/analytics/admin/institutions/:institutionId/overview` exists but unverified without institution records |
| Institution switching works | **BLOCKED** | Blocked on `Institution` list API |
| Cross-institution data isolation | **FAIL (Existing Gap)** | `getUserInstitutionIds` reads `studentProfile` and fails open when empty |
| Pagination and filters | **BLOCKED** | Blocked on `Institution` list API |
| No fabricated reports | **PASS** | No mock/fabricated institution data added |
| Performance optimized | **NOT TESTED** | Blocked prior to implementation |
| Memory stability | **NOT TESTED** | Blocked prior to implementation |
| Existing RBAC preserved | **PASS** | No code modified |
| Engineering standards passed | **NOT TESTED** | Blocked at Phase 1 Stop Condition |
| QA standards passed | **NOT TESTED** | Blocked at Phase 1 Stop Condition |
