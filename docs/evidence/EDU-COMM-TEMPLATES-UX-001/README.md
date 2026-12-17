# EDU-COMM-TEMPLATES-UX-001 — Audit, Gaps, Variable Registry & Evidence

## 1. Existing Architecture Audit

- **Database (`services/api/prisma/schema.prisma`)**: **Zero** communication template, template category, or template version models exist.
- **Backend (`services/api/src/modules/admin-communications/admin-communications.service.ts`)**:
  - `SYSTEM_TEMPLATES` (lines 21–112) is a static in-memory registry of 10 templates (`WELCOME`, `REGISTRATION_CONFIRMATION`, `TUTOR_APPROVAL`, `CLASS_REMINDER`, `ASSIGNMENT_REMINDER`, `EXAMINATION_REMINDER`, `RESULT_PUBLICATION`, `ATTENDANCE_ALERT`, `PAYMENT_REMINDER`, `GENERAL_ANNOUNCEMENT`).
  - Only two endpoints exist in `AdminCommunicationsController`:
    - `GET /api/v1/admin/communications/templates` (`listTemplates()`)
    - `POST /api/v1/admin/communications/templates/validate` (`validateTemplate(dto)` — validates placeholders and strips HTML tags).
  - Channels available (`getSummary()`): `inApp: true`, `email: emailAvailable`, `sms: false`, `whatsapp: false`.
- **Verified Gaps (Stop Conditions — Not Invented / No Unapproved Migrations)**:
  1. **No DB Template Models or CRUD Endpoints:** Create, Edit, Duplicate, Save Draft, and Archive persistence cannot be implemented without an approved Prisma migration (`CommunicationTemplate`, `CommunicationTemplateVersion`, `CommunicationCategory`).
  2. **No SMS / WhatsApp / Push Providers:** `sms: false` and `whatsapp: false`; push notification templates are not integrated.

## 2. Variable Registry (Actual Backend Placeholders)

Derived from `SYSTEM_TEMPLATES`:
- `recipientName`, `role`, `programName`, `tutorName`, `classTitle`, `startTime`, `assignmentTitle`, `dueAt`, `examTitle`, `startAt`, `durationMinutes`, `studentName`, `date`, `invoiceNumber`, `dueDate`, `title`, `message`.

## 3. Implemented Safe Enhancements

- Created `apps/web/src/components/admin-communications/AdminTemplateLibrary.tsx` and wired it into `AdminCommunicationsCenter.tsx`:
  - Summary cards (`System Templates`, `Categories`, `Dynamic Variables`, `Custom CRUD / Drafts: Schema Pending`).
  - Honest disclosure banner explaining system-only templates vs pending DB schema for custom CRUD.
  - 250ms debounced search across name, key, subject, and placeholders + Category filter.
  - Interactive **Template Preview & Validation** panel backed by `POST /api/v1/admin/communications/templates/validate`, clearly labeled as sample preview data (never sends messages), showing missing-variable errors and HTML-sanitized rendered subject/body.

## 4. Test Evidence

- Web type-check (`npm.cmd run typecheck`): **PASS**
- API communications unit tests (`admin-communications.spec.ts`): **PASS** (5/5)
- Web full unit suite (`npm.cmd test`): **PASS** (48 passed, 1 skipped [`apiUrl.live.test.ts`]; 502 passed, 2 skipped)
- Web build (`npm.cmd run build`): **PASS** (verified on completion)
- 40-cycle live browser memory profiling & production screenshots: **NOT TESTED** (not deployed; no authenticated browser session).
