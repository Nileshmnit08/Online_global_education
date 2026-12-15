# EDU-WEB-035 — Parent & Child Assignment Integration: Implementation

Date: 2026-12-15. Local changes only: nothing committed, pushed or deployed. No migration, no production data, no environment change.

## Root cause

The API's parent assignment source was a stub answering `NOT_INTEGRATED`, and the web page was a fixed notice that called nothing. A duplicate route also hid the only real list endpoint behind the stub. Details: [audit](EDU-WEB-035-AUDIT-REPORT.md).

## Read this before releasing

**Parents will see "Assignments are not shared with you yet" until `VIEW_ASSIGNMENTS` is granted on their link.** Default linking does not grant it, and no screen grants it. This sprint enforces the existing rule and does not widen it. See the decision in section 6 of the audit.

## Endpoints

| Method and path (under `/api/v1`) | Change |
| --- | --- |
| `GET parents/me/children/assignments?studentId&courseId&status&group` | New. All shared children: per-child counts, totals, course list, assignments. |
| `GET parents/me/children/:studentId/assignments/:assignmentId` | Replaced. Stricter authorization, curated fields. |
| `GET parents/me/children/:id/assignments` | Now returns real figures and items. |
| `GET parents/me/dashboard`, `GET parents/me/children/:id/dashboard` | Assignment section now real. |

The two parent routes in `AssignmentsController` are removed, with their service methods. No web, public-web or mobile code called them.

## Status rules

Taken from the newest attempt that was handed in. A draft started afterwards does not undo it.

| Status | When |
| --- | --- |
| Not started | Nothing handed in, no draft, not past due |
| In progress | Draft only, not past due |
| Overdue | Nothing ever handed in and the due time has passed |
| Revision required | Returned by the tutor |
| Submitted | Handed in, no published evaluation |
| Under review | Marked under review, no published evaluation |
| Graded | A published evaluation exists |

Cards: **Total = Pending + Submitted + Graded.** Pending includes Overdue, as on the student pages.

## Web

- `/parent/assignments`: child selector, five cards, tabs, search, course, status and due-date filters, list with 10 per page, details dialog, and loading, error and empty states.
- `/parent/dashboard`: "Pending Assignments" now counts all shared children. New panel with upcoming deadlines, recent submissions, recently released grades and progress per child.
- `ParentFamilyDashboard` (shared component): assignment line shows real figures.

## Files

- New: `services/api/src/modules/parents/assignments/` (service, controller, status rules), `apps/web/src/components/parent/` (page, dashboard panel), `apps/web/src/lib/parentAssignments.ts`.
- Changed: parents module, parents service, monitoring interfaces; assignments controller, service and module; the parent dashboard and section pages.

## Screenshots

- [All children](frontend/screenshots/edu-web-035-all-children.png)
- [Details](frontend/screenshots/edu-web-035-details.png)
- [Dashboard](frontend/screenshots/edu-web-035-dashboard.png)
- [Mobile](frontend/screenshots/edu-web-035-mobile.png)
- [Not shared](frontend/screenshots/edu-web-035-not-shared.png)

## Release notes

Deploy the API and web together: the new page calls an endpoint the current API does not have, and would show its error state. No migration is needed.

## Existing problems found, not fixed

1. `POST assignment-uploads/initiate` returns 500 on the real schema: it writes resource status `ACTIVE`, which the database rejects (`DRAFT`, `READY`, `ARCHIVED`).
2. `assignments.lesson_id` references the old `lessons` table, so an assignment cannot be linked to a current lesson. Proposed change, **not applied, needs approval**: clear any `lesson_id` not present in `course_lessons`, drop `assignments_lesson_id_fkey`, and recreate it referencing `course_lessons(id) ON DELETE SET NULL`.
3. The parent check used by learning progress and analytics is defective (see the security report).

## Remaining limitations

- No way to grant `VIEW_ASSIGNMENTS` in the product.
- Attachments are listed by name; file storage is not connected.
- Marks are covered by `VIEW_ASSIGNMENTS`; `VIEW_RESULTS` (examinations) is not also required.
- The combined list is not paginated by the server and reads submissions once per assignment. Fine at current size.
- The academic-context filter on the older per-child endpoint does not narrow assignments, which are not tied to an enrolment.
- Parents receive no assignment notifications.
