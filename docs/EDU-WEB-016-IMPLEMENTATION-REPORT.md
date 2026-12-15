# EDU-WEB-016 Implementation Report: Student Enrolment & Course Registration

## Architecture

The sprint extends the existing enrolment module, course pages and My Courses page. No second dashboard, model or enrolment flow was created.

```
Web (Next.js)  ──/api/v1──>  NestJS  ──Prisma──>  PostgreSQL
                             student identity comes from the access token only
```

## Database

**No migration and no schema change.**

- Duplicate prevention: inside one transaction, a PostgreSQL advisory lock keyed on (student, course) is taken, the existing record is re-checked, then the row is inserted.
- Cancellation sets `status = DROPPED` and `actual_end_date`. The record and lesson progress are kept.
- A later registration creates a new record, so history is complete.
- There is still no unique index, so code that writes to the table without this method is not protected. A partial unique index would close that and needs a migration and approval.

## APIs

| Method and path | Who | Change |
|---|---|---|
| `POST /enrolments/courses` | Student, academic manager, platform admin, super admin | Role restriction added; duplicate check covers `COMPLETED` and is concurrency-safe; refuses courses with no published version |
| `GET /enrolments/me/courses` | Signed-in user, own records | Now also returns `course` (title, status, subject, level, hours) and `canCancel` |
| `POST /enrolments/courses/:id/cancel` | Same roles as registration, own records | **New**. 404 if not yours, 403 if not self-made, 409 if not pending or active. Audited |
| `GET /admin/courses/:courseId/enrolments?page&limit` | Super admin, platform admin | **New**. Name, email, status, source, start and end dates |

## Web

| Route or component | Change |
|---|---|
| `/dashboard/my-courses` | **New**. Redirects to `/student/courses`, which holds the dashboard |
| `/student/courses` | "My courses" and "Enrolment history" views; cards gain cover, tutor, enrolment date and lesson count; error and retry for enrolment data |
| Course page (`/student/explore/:id`) | Confirmation message, enrolment date and status, link to My Courses, cancel, "you cancelled" notice |
| Public course page (`/courses/:id`) | Fact chips and module count |
| Admin course editor | "Enrolment records" card, loaded only when opened |

## Files changed for this sprint

**API** (`services/api/src/modules`)

- `enrolments/`: `enrolment.controller.ts`, `enrolment.service.ts`, `enrolment.repository.ts`, `enrolment-validation.service.ts`, `interfaces/enrolment.interfaces.ts`, `tests/in-memory-enrolment.repository.ts`, `tests/course-registration.spec.ts` (new)
- `course-admin/`: `course-admin.controller.ts`, `course-admin.service.ts`, `dto/course-admin.dto.ts`

**Web** (`apps/web`)

- New: `src/app/dashboard/my-courses/page.tsx`, `src/components/student/EnrolmentHistory.tsx`, `src/components/student/CancelEnrolment.tsx`, `src/components/admin-courses/enrolments.tsx`, `tests/enrolment.test.ts`, `e2e/enrolment.spec.ts`, `e2e/enrolment-seeded.spec.ts`
- Changed: `src/app/student/courses/page.tsx`, `src/components/course/CourseCard.tsx`, `src/components/discovery/details.tsx`, `src/components/public-courses.tsx`, `src/components/admin-courses/editor.tsx`, `src/components/admin-courses/shared.tsx`, `src/hooks/discovery.ts`, `src/hooks/courseAdmin.ts`, `src/lib/student.ts`

The working tree also holds uncommitted work from EDU-WEB-014 and EDU-WEB-015. Nothing has been committed.

## Screenshots

`docs/frontend/screenshots/edu-web-016-*` (desktop and mobile): public course, enrolled confirmation, My Courses, history, admin records.

The two reference designs were used for layout ideas only. Ratings, enrolled totals, certificates and images from them were not reproduced, because the platform holds no such data.

## Known limitations

1. **Tutor access hole from EDU-WEB-015 is still open** (a tutor can claim a course ID and edit its draft). Recommended before deployment.
2. Nothing marks a course enrolment `COMPLETED`; 100% lesson progress shows as completed on the card while the enrolment stays "Active".
3. No approval, payment or refund flow. `PENDING` is displayed if present but never created here.
4. No course images exist; cards use a coloured placeholder.
5. Tutor names come from the public tutor search, which returns at most 50 published tutors. Beyond that a card can wrongly show "Not listed".
6. Cancellation has no time limit and no reason field.
7. "Create a student account" from a course page does not return to that course; "Log in to enrol" does.
8. The enrolment history is not paginated.
9. Deploy the API before the web app: the new screens call new endpoints.
