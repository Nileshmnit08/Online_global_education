# EDU-WEB-035 — Parent & Child Assignment Integration: Audit

Date: 2026-12-15. Audit of the local working tree. No production system was read or changed.

## 1. Root cause

Two placeholders, one on each side. No database relationship or field is missing.

1. API: `DefaultAssignmentSummaryProvider` (`parents/monitoring/default-monitoring-providers.ts`) is a stub that always answers `NOT_INTEGRATED` with null counts. `ParentsService.getChildDashboard` also hard-codes `NOT_INTEGRATED`.
2. Web: `/parent/assignments` (`apps/web/src/app/parent/[section]/page.tsx`) is a fixed "not connected yet" notice that calls no API.

## 2. Further defects found

| # | Defect | Effect |
| --- | --- | --- |
| A | `GET parents/me/children/:id/assignments` is registered twice (`ParentsController` and `AssignmentsController`). `ParentsModule` loads first, so the stub answers and the real list is unreachable. | The existing parent list never runs. |
| B | `isParentAuthorizedForStudent` looks for `VIEW_LEARNING_PROGRESS`, `VIEW_ACADEMIC_PROGRESS` or `learning_progress.view`. None of these is a guardian permission code. | A normally linked parent (4 default permissions) is refused. |
| C | The same function returns `true` when a link has no permission rows. | Fails open. |
| D | The existing parent assignment responses return raw rows (`createdBy`, evaluator IDs, the child's written answer). | More than a parent needs. |

The assignment detail route used B and C. Learning progress and analytics endpoints also use that function; they are outside this sprint and listed in the security report.

## 3. Relationship mapping

```
users (parent)
  └─ student_guardian_relationships  (guardian_user_id → student_id, access_status)
       └─ guardian_access_permissions  (permission_code, permission_status)
users (student) = student_id
  ├─ course_enrolments / academic_group_members
  └─ assignment_submissions (student_id) ─ assignment_evaluations (evaluation_status, published_at)
                                         └ assignment_submission_files
assignments (course_id, module_id?, lesson_id?, due_at, status)
  ├─ assignment_targets  (STUDENT | ACADEMIC_GROUP | CLASS | COURSE_ENROLMENT)
  └─ assignment_resources
```

Everything needed exists. No new table, column or migration.

## 4. Existing rules to reuse

- Which assignments a child has: `listAssignmentsForStudent` (published only; direct, group, class and course targets). Same list the student sees.
- Release of a grade: the evaluation is `PUBLISHED`. Drafts are never shown.
- Overdue: nothing was ever handed in and the due time has passed (`apps/web/src/lib/student.ts`).
- Pending includes overdue work, as on the student pages.

## 5. Authorization rule

Access to a child's assignments requires all of:

1. a relationship between this parent and this child with `access_status = ACTIVE`, and
2. a permission row `VIEW_ASSIGNMENTS` with status `GRANTED`.

This is the rule `ParentMonitoringService` already applies. Child IDs from the browser are only used to narrow what the server has already resolved for the signed-in parent.

## 6. Decision needed: how `VIEW_ASSIGNMENTS` gets granted

The default permissions on linking are `VIEW_PROFILE`, `VIEW_ENROLMENT`, `VIEW_PROGRESS` and `RECEIVE_NOTIFICATIONS`. `VIEW_ASSIGNMENTS` is not among them, and **no screen in the product grants it**. It can be granted today only through `PUT /api/v1/parents/me/children/{studentId}/permissions`, by the student, an administrator, or a primary guardian holding `MANAGE_CONSENT` (for another guardian).

So after this sprint, existing parents see "Assignments are not shared with you" until someone grants the permission. Options, none implemented here because each changes who can see student data:

1. Add a student-facing "share with parent" switch (new screen and a student-side list of guardians). Recommended: the student or guardian consent stays explicit.
2. Add `VIEW_ASSIGNMENTS` to the default set and grant it to existing active links (the second part changes production data).
3. Add an administrator screen to grant it.

## 7. Plan

One `ParentAssignmentsService` in the parents module serves the aggregate list, the detail view and the dashboard summary. The duplicate routes in `AssignmentsController` are removed. The web page and dashboard call the new endpoint.
