# EDU-WEB-015 — Implementation Report: Admin Access & Course Management CMS

Nothing has been committed, pushed or deployed. No database migration was added.

## 1. What was built

- **Admin sign-in** at `/admin/login`, using the existing login. An account without `SUPER_ADMIN` or `PLATFORM_ADMIN` is signed out again. Signed-out visitors to `/admin/*` are sent there.
- **First-administrator command** (section 2).
- **Dashboard** with total, published, draft, pending-review, student and tutor counts and recent course activity, all from the database.
- **Course Management** (`/admin/courses`): list with search, category and status filters and pagination; create; edit; preview; publish, unpublish, archive, restore; modules, lessons and learning outcomes; tutor assignment; prerequisites; adding a subject or education level from the form.
- **Public site**: `/courses` with search, subject and difficulty filters, pagination, skeleton, empty state, error state with Retry, and a check that the response has the expected shape. New `/courses/[courseId]` page.

## 2. Provisioning the first administrator

Run this yourself, after the API changes are in the checkout you run it from. It was not run against the production database.

```powershell
cd services\api
npm ci
npm run build
npm run admin:bootstrap
```

1. The command reads `DATABASE_URL` from the environment or `services/api/.env`.
2. It prints `Database: host:port/name`. **Check this is the database you mean; press Ctrl+C if not.**
3. Enter the email, then the password twice (not echoed). Password: 12–128 characters with upper case, lower case and a number.
4. Success prints `Administrator created and verified`. Sign in at `/admin/login`.

Without a terminal, set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` for that one run and remove them afterwards. This path does not pause after printing the database. The interactive prompt has not been exercised by a test; the environment-variable path has.

The command creates one new `SUPER_ADMIN` in a single locked transaction. It refuses if any `SUPER_ADMIN` exists or the email already belongs to an account, so it never promotes an existing user. It records an `ADMIN_BOOTSTRAPPED` authentication event and never prints the password.

## 3. Reused

Models: `User`, `Role`, `UserRole`, `Course`, `CourseVersion`, `CourseModule`, `CourseLesson`, `LessonContentBlock`, `CoursePrerequisite`, `Subject`, `EducationLevel`, `EducationPathway`, `TutorProfile`, `TutorSubjectExpertise`, `StudentCourseEnrolment`, `ContentPublicationReview`, `ContentAuditLog`, `AuthenticationEvent`.

Services and code: the identity login and session, global guards, `PrismaService`, `AcademicService` (subjects and levels), the module, lesson and draft-version routes, and the discovery page components.

## 4. API

New, all limited to `SUPER_ADMIN` and `PLATFORM_ADMIN`, under `/api/v1/admin/courses`:

| Method | Path | Purpose |
|---|---|---|
| GET | `/summary` | Dashboard counts and recent activity |
| GET | `/options` | Subjects, levels, pathways, tutors |
| POST | `/subjects`, `/levels` | Add reference data |
| GET | `/`, `/:courseId` | List; detail with curriculum and readiness |
| POST | `/` | Create a draft |
| PUT | `/:courseId` | Edit a draft |
| POST | `/:courseId/publish`, `/unpublish`, `/archive` | Publication |

Changed:

- `GET /courses/catalogue`: non-administrators always get published courses; the `status` parameter is ignored for them.
- `GET /courses/:courseId` (and the content routes that rely on it): a non-published course is refused except to administrators, assigned tutors and learners already enrolled.

Publishing requires a title, a description of at least 20 characters, subject, level, at least one module, at least one lesson in every module, content in every lesson and clean scans on attached files. It updates the version and the course and writes the audit record in one transaction.

Audit actions: `COURSE_CREATED`, `COURSE_UPDATED`, `COURSE_PUBLISHED`, `COURSE_UNPUBLISHED`, `COURSE_ARCHIVED`, `COURSE_RESTORED`.

## 5. Files

Database objects: none created or altered.

API (`services/api`):

- New: `src/modules/course-admin/` (controller, service, module, DTOs, readiness rules, tests), `src/cli/bootstrap-admin.ts` and its test.
- Changed: `src/app.module.ts`, `package.json` (`admin:bootstrap`), `learning-content.repository.ts`, `learning-content.service.ts`, the in-memory test repository.

Web (`apps/web`):

- New pages: `(public)/admin/login`, `(public)/courses/[courseId]`, `admin/courses`, `admin/courses/new`, `admin/courses/[courseId]`, `admin/courses/[courseId]/preview`.
- New code: `components/admin-courses/`, `components/admin-login.tsx`, `components/public-courses.tsx`, `lib/courseAdmin.ts`, `lib/publicCourses.ts`, `hooks/courseAdmin.ts`.
- Changed: `(public)/courses/page.tsx`, `admin/dashboard/page.tsx`, `components/portal-shell.tsx`, `lib/nav.ts`, exports in `components/discovery/`.
- Tests: `e2e/admin-cms.spec.ts`, `e2e/admin-cms-seeded.spec.ts`, `tests/courseAdmin.test.ts`; one expectation in `e2e/mocked.spec.ts` (admin pages now redirect to `/admin/login`).

## 6. Deployment requirements

1. Confirm the production database has every migration through `0029`. Publishing and auditing depend on the column names that `0029` introduces. This was not checked against production.
2. Deploy the API, then the web app. The new admin screens need the new routes.
3. Run the provisioning command.
4. In the first course, add a subject and an education level: production had none. No tutor can be assigned until a tutor account with a profile exists.
5. Decide on finding S3 (audit report) before tutors are allowed to register on a site with real course content.

## 7. Known limitations and deferred work

- **No thumbnail, short description or price**: the `Course` table has no columns for them. Adding them needs a migration and your approval.
- Learning outcomes are entered per lesson and combined on the course page.
- Lessons written in the admin screens are plain text. File and video upload, and reordering modules or lessons, are not in these screens.
- Details of a published or archived course are read-only; unpublish or restore first.
- A new curriculum version copies lessons under new IDs, so enrolled learners' progress on the old lessons does not carry over. This is how the existing versioning works.
- Public filters are subject (grouped by category) and difficulty; the catalogue API has no category parameter.
- Findings S2–S6 in the audit report remain open.
