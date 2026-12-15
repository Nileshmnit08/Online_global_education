# EDU-WEB-015 — Audit Report: Admin Access & Course Management CMS

Audit of the repository and the deployed site before this sprint's code changes. The earlier learner-facing discovery sprint also used the number EDU-WEB-015; its reports are now in `docs/frontend/EDU-WEB-015-DISCOVERY-*.md`.

## 1. Starting state

- Branch `main`, HEAD `6b45c17`, in step with `origin/main`.
- Uncommitted work from EDU-WEB-014 and from the discovery sprint was present and has been kept.
- Prisma schema: 160 models. Relevant ones: `User`, `Role`, `UserRole`, `Course`, `Subject` (`subjectCategory` is the only category), `EducationLevel`, `EducationPathway`, `TutorProfile`, `TutorSubjectExpertise` (the only course–tutor link), `CourseVersion` → `CourseModule` → `CourseLesson` → `LessonContentBlock`, `CoursePrerequisite`, `StudentCourseEnrolment`, `ContentAuditLog`.

## 2. Implemented, partial, missing

| Area | State | Detail |
|---|---|---|
| Email/password login, argon2id, refresh cookie, logout | Implemented | Shared by all roles |
| Server-side role and permission guards | Implemented | Roles are re-read from the database on every request |
| Self-registration as admin | Blocked | Only STUDENT, PARENT, TUTOR |
| `/admin/*` route protection | Implemented | Sent signed-out visitors to `/login` |
| `/admin/login` | Missing | |
| First-administrator provisioning | Missing | No command, seed or endpoint |
| Admin dashboard | Partial | No draft or pending counts, no course activity; user counts capped at 50 |
| Course create/update API | Partial | Subject and level cannot be changed after creation |
| Modules and lessons API | Implemented | Versioned; published versions are immutable |
| Publishing | **Broken** | See section 4 |
| Unpublish, archive a course | Missing | Only a course *version* could be archived |
| List courses in every status | Missing | |
| Admin assigns a tutor | Missing | Only tutor self-declaration |
| Public `/courses` | Partial | First 24 only; no search, filters, pagination or detail page |
| Thumbnail, short description, price | Missing from the schema | |

## 3. Why `/courses` showed "Loading courses…"

**The endless loading could not be reproduced.** On the live site, in Edge, the page reached "No courses published yet" within 4 seconds. It made one API call, `GET /api/v1/courses/catalogue?limit=24`, which returned 200.

What was established:

- The server-rendered HTML contains the loading placeholder, so anything that reads the page without running JavaScript sees "Loading courses" permanently.
- Production had **0 courses**, 0 subjects, 0 education levels, 0 tutors and 3 pathways. `/health` reported the database connected.
- There was no working way to get a course onto the page (section 4).

One further route to indefinite loading follows from the query library's defaults, though it was not reproduced here: a browser that reports itself offline pauses the request rather than failing it. The new public pages disable that behaviour.

## 4. Publishing was disconnected

Two separate course structures exist:

- **Versions → modules → lessons** (used by the catalogue and by learners). Publishing a version did not set `Course.status`.
- **Chapters → topics** (academic CMS). Its publish step set `Course.status = 'PUBLISHED'` but required chapters and produced a version with no modules.

The public catalogue lists by `Course.status`, so neither route produced a published course with lessons.

## 5. Security findings

| # | Finding | How established | State |
|---|---|---|---|
| S1 | Anonymous callers could list drafts with `?status=DRAFT`; a non-published course with a published version was readable by anyone | Draft listing reproduced on a throwaway database; the second from code | **Fixed** |
| S2 | `POST /enrolments/courses` has no role guard: parent and tutor accounts can enrol | Reproduced | Open |
| S3 | **A tutor can attach their own expertise to any course ID and thereby gain edit rights on it**, including drafts | **Reproduced** on a throwaway database with a newly registered tutor | **Open — see below** |
| S4 | Any user with an active group-instructor row is treated as assigned to *every* course | From code | Open |
| S5 | No migration grants permissions to `PLATFORM_ADMIN`, so permission-guarded academic routes refuse that role | From migrations | Open; `SUPER_ADMIN` bypasses the check |
| S6 | The legacy chapter publish route can mark a course published without any lesson | From code; needs `academic.publish` | Open |

**S3 in practice:** tutor accounts are self-registrable. A new tutor was refused a draft (403 to read, 403 to add a module), added that course ID as their own expertise (201), and could then read it (200) and add a module (201). Such a tutor cannot publish, but can read an unpublished course, edit its draft curriculum, and appear as its tutor on the public page. Fixing it changes how tutor assignment is authorised, which the sprint rules reserve for approval. Recommended fix: refuse `courseId` on self-declared expertise and let only administrators link a tutor to a course.

## 6. Database policies

Row-level security is enabled on seven tables (student profiles, enrolments, live classes, assignments, examinations, scores, reports). The course tables have none. No policy was changed.
