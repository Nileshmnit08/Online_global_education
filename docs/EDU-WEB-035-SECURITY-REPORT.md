# EDU-WEB-035 — Security

## Rule enforced

Every parent read needs an `ACTIVE` relationship **and** a granted `VIEW_ASSIGNMENTS` permission, checked on the server from the signed-in user. Roles allowed on the new routes: `PARENT`, `PLATFORM_ADMIN`, `SUPER_ADMIN`; the relationship is required for all three.

## Verified (`parent-assignments.db.spec.ts`, real schema)

| Case | Result |
| --- | --- |
| Not signed in | 401 |
| Student or tutor calling the parent list | 403 |
| Unrelated child ID, list or detail | 403 |
| Parent with no children | 403 on detail, empty list |
| Another child's or an unpublished assignment under an allowed child ID | 404 |
| Linked with default permissions only | Child named, no assignments; 403 on filter and detail |
| Parent granting themself the permission | 403 |
| Permission revoked, or relationship revoked | Access ends on the next request |
| Parent edits, publishes or submits | Refused |
| Unreleased mark or feedback, private notes, child's written answer, evaluator ID, creator ID, storage key or link | Absent from responses |

Each read is recorded in `parent_dashboard_access_logs`.

## Changes to access

Nothing is widened. The old detail route allowed a relationship with no permission rows and refused one with the default rows; both cases are now refused unless `VIEW_ASSIGNMENTS` is granted.

## Database policies

Unchanged. In the migrations, `assignments` has a row-level security policy; I found none on submissions, evaluations or the guardian tables. Authorization for this feature is enforced by the API.

## Open finding, outside this sprint (recommend fixing next)

`isParentAuthorizedForStudent` (`learning-delivery.repository.ts`) still serves parent learning-progress and analytics endpoints. It:

- returns **true** for an active relationship with no permission rows (fails open), and
- otherwise looks for permission codes that do not exist, so a normally linked parent is refused.

The fix is to require `ACTIVE` plus a granted `VIEW_PROGRESS`. It changes who can read those pages, so it is left for your approval.
