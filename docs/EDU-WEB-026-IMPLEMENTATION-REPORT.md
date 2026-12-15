# EDU-WEB-026 Tutor Courses, Teaching Services: Implementation Report

Nothing has been committed, pushed or deployed. **No database change.**

## Release order

This page uses the class figures and the class card from EDU-WEB-025, which is also uncommitted in the same working tree. Release 025 first or together, with migration `0033_class_sessions.sql` applied. Without it, "Total classes" shows "—" and the class card shows an error; the rest of the page works.

## What changed on `/tutor/courses`

- **Status line:** whether services are configured and how many are live, and the number of weekly availability windows with time zone, each only from a successful response.
- **Figures:** total, published and draft courses, enrolled students, total classes, average progress on required lessons.
- **Teaching services:** add, edit, set price, submit for approval, deactivate, activate, remove; add and remove subjects.
- **Courses:** existing search and filters, plus grid or list view, lesson count, duration, average progress, and "Manage course" or "Continue editing".
- Links to classes, students and analytics, and today's and next class.

| State | What the tutor sees |
|---|---|
| Loading | Loading indicator |
| Configured | The services |
| None, confirmed by the API | Empty state with what to do next |
| Request failed or unexpected response | Error with Retry |
| Profile not approved or no subject | A list of what is missing; no add button |

## Workflow for a tutor

Add a subject (if none) → Add teaching service (saved as draft) → Set price → Submit for approval → an administrator approves → Live.

## API changes

| Change | Detail |
|---|---|
| `GET /tutors/me/services` | Each service now includes `activePricing` |
| `POST /tutors/me/services/:id/activate` | New. Only for an approved, deactivated service of an approved tutor |
| `/tutors/me/services*` | Now restricted to the `TUTOR` and `TEACHER` roles |
| `POST /tutors/me/services` | A linked course must be one the tutor teaches |
| `GET /tutors/me/courses` | Each course now includes `lessonCount` and `estimatedDurationHours` |

## Files

- API: `tutors/services/tutor-services.controller.ts`, `tutor-services.service.ts`, `tutor-workspace/tutor-workspace.service.ts`.
- Web, new: `lib/teaching.ts`, `components/tutor/services.tsx`, `components/tutor/courses-overview.tsx`.
- Web, changed: `app/tutor/courses/page.tsx`, `components/tutor/lists.tsx`, `components/tutor/legacy.tsx`, `hooks/tutor.ts`, `lib/tutor.ts`.
- The old component in `apps/public-web` is no longer used by `apps/web` and was left as it is.

## Known limitations

1. An approved service cannot be edited on screen. The API still allows it without new approval (see the security report).
2. Packages, group capacity, per-service durations and languages have API support but no screen.
3. A tutor does not see why a service was rejected.
4. The status is shown at the top of the page, not in the portal's top bar as in the mockup.
5. Courses have no cover image; none is stored.
6. Duration is the figure set on the course, shown only when above zero.
7. Courses are assigned by an administrator, so there is no "Create new course" button.
8. The mockup's fixed offering tiles (Doubt Solving, Mentoring and so on) are not shown; only services the tutor has created appear. There is no "Student Mentoring" service type.
