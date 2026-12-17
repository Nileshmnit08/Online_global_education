# EDU-ADMIN-SUPPORT-001 — Existing Architecture Audit & Gap Analysis

## 1. Pre-Sprint Standards Check

- `CLAUDE.md`: **Missing** in repository root.
- `docs/engineering/EDU-ENGINEERING-STANDARD-001.md`: **Missing**.
- `docs/engineering/EDU-ENGINEERING-QA-002.md`: **Missing**.
- Authoritative existing standards located:
  - `docs/architecture/technical-standards.md` (API versioning `/api/v1/...`, OpenAPI 3.1, `{ data, meta, error }` envelope, strict TS, forward-only migrations, `audit_logs`, WCAG 2.2 AA).
  - `docs/adr/0002-api-communication-standards.md`.
- Git state at audit time: Branch `main`, latest commit `f6077bb`, with existing uncommitted changes (`ADMIN-USERS-002` and pending evidence) preserved untouched.

## 2. Existing Architecture Audit

### Database (`services/api/prisma/schema.prisma`)
- **Support Ticket Models:** **None exist.** Searches for `support`, `ticket`, and `escalation` across `services/api/prisma/schema.prisma` returned only `supportingEvidenceReference` on `TutorReviewDispute` (line 2192).
- **Migrations Directory:** `services/api/prisma/migrations/` does not exist.
- **Reusable Existing Models:**
  - `User` (`id`, `email`, `mobileNumber`, `accountStatus`, `profile`, `studentProfile`, `parentProfile`, `tutorProfile`)
  - `Notification` (line 1361) & `NotificationDeliveryAttempt` (line 1388)
  - `AuthorizationAuditLog` (line 138) — module-specific audit tables are used elsewhere (`ContentAuditLog`, `AssignmentAuditLog`, `ExaminationAuditLog`, `AnalyticsAuditLog`).

### Backend (`services/api/src/modules/`)
- **Support Module:** **None exists** (30 modules present; no `support` or `admin-support` module).
- **RBAC (`services/api/src/modules/authorization/admin-roles.ts`):**
  - `support.manage` exists in `ADMIN_PERMISSION_CATALOGUE` (`{ code: 'support.manage', resource: 'support', action: 'manage', module: 'support', description: 'Manage support tickets and escalations' }`).
  - Granted to: `SUPER_ADMIN` (all permissions), `OPERATIONS_ADMIN`, `PLATFORM_ADMIN`.
  - Denied to: `ACADEMIC_ADMIN`.
  - **Gap:** Granular permissions (`support.view`, `support.assign`, `support.escalate`, `support.resolve`, `support.internal_note`) do not exist.
- **Storage / Attachments:** `apps/web/src/lib/upload.ts` uses `/assignment-uploads/initiate` and `/assignment-uploads/complete` (scoped to `LearningResource` / assignments). No generic support-ticket attachment upload endpoint exists.

### Frontend (`apps/web/src/`)
- `/admin/support` is rendered in `apps/web/src/app/admin/[section]/page.tsx` (lines 99–103) as:
  ```tsx
  <ComingSoon title="Support desk is not implemented yet">
    Administrative support tickets, escalations, and helpdesk workflows will be implemented in a future sprint.
  </ComingSoon>
  ```
- `apps/web/src/lib/nav.ts` (line 107) registers `a('support', 'Support', 'portal.nav.support', LifeBuoy, true)` (`soon: true`).
- `apps/web/src/lib/admin-rbac.ts` (line 96) maps `support: 'support.manage'`.

## 3. Proposed Smallest Safe Database Schema (Unapplied — Requires Approval)

### Proposed Enums & Models (Prisma)
- `SupportTicketStatus`: `OPEN`, `IN_PROGRESS`, `PENDING_CUSTOMER`, `ESCALATED`, `RESOLVED`, `CLOSED`
- `SupportTicketPriority`: `LOW`, `MEDIUM`, `HIGH`, `URGENT`
- `SupportTicketCategory`: `ACCOUNT`, `BILLING`, `TECHNICAL`, `COURSE`, `LIVE_CLASS`, `OTHER`
- `SupportEscalationStatus`: `OPEN`, `ACKNOWLEDGED`, `RESOLVED`
- `SupportTicket`:
  - `id` (UUID PK), `ticketNumber` (unique string), `subject`, `description`, `category`, `priority`, `status`, `requesterId` (FK -> `User.id`), `assignedAgentId` (nullable FK -> `User.id`), `dueAt` (nullable DateTime for overdue calculation once SLA policy is defined), `resolvedAt`, `closedAt`, `version` (Int default 1 for optimistic concurrency), `createdAt`, `updatedAt`.
  - Indexes: `(status, priority)`, `(assignedAgentId, status)`, `(requesterId, createdAt)`, `(dueAt)`.
- `SupportTicketMessage`:
  - `id` (UUID PK), `ticketId` (FK -> `SupportTicket.id` onDelete Cascade), `authorId` (FK -> `User.id`), `body`, `isInternalNote` (Boolean default false), `createdAt`.
  - Index: `(ticketId, createdAt)`.
- `SupportTicketEscalation`:
  - `id` (UUID PK), `ticketId` (FK -> `SupportTicket.id`), `level` (Int), `reason` (Text), `escalatedById` (FK -> `User.id`), `ownerId` (nullable FK -> `User.id`), `status` (`SupportEscalationStatus`), `escalatedAt`, `resolvedAt`.
  - Index: `(ticketId, status)`.
- `SupportTicketAuditLog`:
  - `id` (UUID PK), `ticketId` (FK -> `SupportTicket.id`), `actorId` (FK -> `User.id`), `action` (VarChar), `metadata` (JsonB), `createdAt`.
  - Index: `(ticketId, createdAt)`.

### Backward Compatibility & Rollback
- **Backward Compatibility:** Purely additive (new enums and tables only; zero modifications to existing tables).
- **Migration:** Forward-only Prisma migration (`prisma migrate dev --name add_support_desk_tables`) after approval.
- **Rollback:** Drop tables in reverse dependency order (`support_ticket_audit_logs`, `support_ticket_escalations`, `support_ticket_messages`, `support_tickets`) and drop the 4 new enums.

## 4. Proposed API Endpoint Inventory (Not Implemented — Blocked on Schema Approval)

Controller: `@Controller('api/v1/admin/support')` guarded by `@Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN', 'PLATFORM_ADMIN')` and `@RequirePermissions('support.manage')`:
- `GET /api/v1/admin/support/summary` — Dashboard counts (`total`, `open`, `unassigned`, `inProgress`, `pendingCustomer`, `escalated`, `resolved`, `overdue`).
- `GET /api/v1/admin/support/tickets` — Paginated, searchable, filterable, sortable ticket list.
- `GET /api/v1/admin/support/tickets/:ticketId` — Ticket details + messages (including internal notes for authorized staff) + escalations + audit trail.
- `PATCH /api/v1/admin/support/tickets/:ticketId/assign` — Assign/reassign agent (with optimistic `version` check).
- `PATCH /api/v1/admin/support/tickets/:ticketId/status` — Status update / resolve / reopen.
- `PATCH /api/v1/admin/support/tickets/:ticketId/priority` — Priority update.
- `POST /api/v1/admin/support/tickets/:ticketId/messages` — Add customer reply (`isInternalNote: false`) or internal note (`isInternalNote: true`).
- `POST /api/v1/admin/support/tickets/:ticketId/escalate` — Create escalation record and update status.

## 5. Missing Business Rules & Blockers

1. **Database Schema Missing (CRITICAL BLOCKER):** No support ticket tables exist in `schema.prisma`, and unapproved migrations are prohibited.
2. **SLA / Overdue Policy Missing:** No SLA durations by priority/category exist in the codebase to compute "Overdue tickets" without inventing rules.
3. **Escalation Policy Missing:** No escalation level definitions or target owner routing rules exist.
4. **Reopen Policy Missing:** No rule defines which statuses/timeframes permit reopening a resolved/closed ticket.
5. **Granular RBAC Permissions Missing:** Only `support.manage` exists; `support.view`, `support.assign`, `support.escalate`, `support.resolve`, `support.internal_note` are not yet in `ADMIN_PERMISSION_CATALOGUE` / `seed-rbac-roles.sql`.
6. **Support Attachment Storage Missing:** Existing upload endpoints are scoped to `/assignment-uploads/*`.
