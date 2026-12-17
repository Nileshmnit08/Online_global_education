# EDU-ADMIN-SUPPORT-001 Completion Report

**Scope:** Administrative Support Desk (`/admin/support`)  
**Status:** **BLOCKED** (Stopped per Section 11 Stop Conditions — missing database structures, missing business rules, and unapproved migrations prohibited)  
**Branch:** `main` (`f6077bb`, all existing uncommitted work preserved; no code modified, no commit/push/deploy performed)

## 1. Pre-Sprint Standards & Architecture Audit Summary

- **Standards Check:**
  - `CLAUDE.md`, `docs/engineering/EDU-ENGINEERING-STANDARD-001.md`, and `docs/engineering/EDU-ENGINEERING-QA-002.md` are **missing** from the repository.
  - Located and reviewed authoritative standards: `docs/architecture/technical-standards.md` and `docs/adr/0002-api-communication-standards.md`.
- **Database Findings:**
  - `services/api/prisma/schema.prisma` has **zero** support ticket, message, attachment, escalation, or support audit models.
  - `services/api/prisma/migrations/` does not exist.
- **Backend Findings:**
  - No `support` module exists in `services/api/src/modules/`.
  - `support.manage` exists in `services/api/src/modules/authorization/admin-roles.ts` (assigned to `SUPER_ADMIN`, `OPERATIONS_ADMIN`, `PLATFORM_ADMIN`; denied to `ACADEMIC_ADMIN`), but granular permissions (`support.view`, `support.assign`, `support.escalate`, `support.resolve`, `support.internal_note`) do not exist.
  - `notifications` module exists; generic support attachment storage does not (uploads are scoped to `/assignment-uploads/*`).
- **Frontend Findings:**
  - `/admin/support` in `apps/web/src/app/admin/[section]/page.tsx` renders `<ComingSoon title="Support desk is not implemented yet" ... />`.
  - `apps/web/src/lib/nav.ts` marks `support` as `soon: true`.

## 2. Gaps, Impact, and Proposed Smallest Safe Implementation

Full details, proposed Prisma models, indexes, rollback plan, and API inventory are documented in `docs/evidence/EDU-ADMIN-SUPPORT-001/README.md`.

- **Gap 1 — Missing Database Models & Unapproved Migration:** Without `SupportTicket`, `SupportTicketMessage`, `SupportTicketEscalation`, and `SupportTicketAuditLog` tables, real database-backed dashboard statistics, ticket CRUD, internal notes, escalations, and audit history cannot be implemented without violating the prohibition on mock data and unapproved migrations.
- **Gap 2 — Missing Business Rules:** Overdue/SLA thresholds, escalation levels/routing, and ticket reopen eligibility rules are not defined in the codebase.
- **Gap 3 — Granular Support Permissions & Attachment Storage:** Only `support.manage` exists, and file uploads are scoped to assignment resources.

## 3. Files Changed

- Created `docs/evidence/EDU-ADMIN-SUPPORT-001/README.md`
- Created `docs/engineering/EDU-ADMIN-SUPPORT-001-COMPLETION-REPORT.md`
- No application, schema, test, or config files were modified.

## 4. Acceptance Criteria Status

| Acceptance Criterion | Status | Notes |
|---|---|---|
| Placeholder removed and replaced with a functional support desk | **BLOCKED** | Blocked on missing DB schema & migration approval |
| Dashboard statistics use real data | **BLOCKED** | No support ticket tables exist in `schema.prisma` |
| Ticket listing and details work | **BLOCKED** | Blocked on DB schema & backend module |
| Search, filters and pagination work | **BLOCKED** | Blocked on DB schema & backend module |
| Assignment and status management work | **BLOCKED** | Blocked on DB schema & backend module |
| Internal notes remain private | **BLOCKED** | Blocked on DB schema & backend module |
| Customer replies work through the approved architecture | **BLOCKED** | Blocked on DB schema & backend module |
| Escalation and audit history work | **BLOCKED** | Blocked on DB schema, escalation policy & migration |
| RBAC is enforced server-side | **NOT TESTED** | `support.manage` exists for `SUPER_ADMIN`/`OPERATIONS_ADMIN`/`PLATFORM_ADMIN`; granular permissions missing |
| Existing modules remain unaffected | **PASS** | Zero application or schema files modified; uncommitted work preserved |
| All applicable engineering and QA gates pass | **NOT TESTED** | Implementation blocked prior to Phase 2/3/4 code changes |

## 5. Next Steps Required to Unblock

1. Approve the proposed Prisma schema (`SupportTicket`, `SupportTicketMessage`, `SupportTicketEscalation`, `SupportTicketAuditLog`) and forward-only migration in `docs/evidence/EDU-ADMIN-SUPPORT-001/README.md`.
2. Confirm business rules for:
   - SLA / overdue ticket thresholds by priority/category.
   - Escalation levels and target owner assignment rules.
   - Ticket reopen eligibility (allowed statuses and time window).
   - Whether `support.manage` suffices or granular `support.*` permissions should be added to `ADMIN_PERMISSION_CATALOGUE` and `seed-rbac-roles.sql`.
   - Whether file attachments should reuse `LearningResource` or add a dedicated `SupportTicketAttachment` model.
