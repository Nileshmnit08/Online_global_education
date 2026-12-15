# EDU-ASSIGN-001 — Subject-wise & student-specific assignments (partial, local only)

Status: implemented locally and uncommitted. Nothing committed, pushed, deployed or migrated.

## Existing architecture (verified in code, not assumed)
- Models (EDU-033): `Assignment` (non-null `courseId`), `AssignmentTarget` (STUDENT / ACADEMIC_GROUP / CLASS / COURSE_ENROLMENT),
  `AssignmentSubmission` (per student, per attempt), `AssignmentEvaluation` (per submission, DRAFT/PUBLISHED, private notes),
  `AssignmentRevisionRequest`, `AssignmentAuditLog`.
- "Recipient" = a `STUDENT` target plus that student's own submissions. There is no separate recipient table. Status is derived
  per student, so one student's submission or grade cannot touch another's. No new model was needed.
- Server-side rules already in `assignments.service.ts`: tutor must be assigned to the course (`tutorCourseIds`), targets must be
  enrolled on that course, edits locked once submissions exist, students see only targeted + enrolled work, private notes stripped,
  evaluation only by a tutor of the course.
- Subject is not stored on `Assignment`; it is `Course.subjectId`, so an assignment can only sit under a subject through a course the tutor teaches.
- Tutor expertise: `TutorSubjectExpertise` (subject, optional course).
- EDU-WEB-019 answer-key/cross-student issues concern *examinations*; they were fixed and documented in EDU-WEB-019-SECURITY-REPORT.md.
  Assignments hold no answer keys. Not re-tested here.

## Root causes
1. `/tutor/assignments` was a legacy per-course console plus the evaluation list: no totals, no subject filters, no creation flow.
2. No endpoint exposed the tutor's subjects, courses or eligible students.

## Added (no schema change)
| Endpoint | Purpose |
|---|---|
| `GET /api/v1/tutors/me/assignments/overview` | totals + per-assignment recipient counts (tutor-scoped) |
| `GET /api/v1/tutors/me/assignments/options` | subjects (expertise ∪ taught courses) and taught courses |
| `GET /api/v1/tutors/me/assignments/eligible-students?courseId&search` | students enrolled on the tutor's courses; 403 for a foreign course |

Creation and publishing reuse `POST /assignments` and `POST /assignments/:id/publish`.

Files: `services/api/src/modules/assignments/tutor-assignments.{service,controller}.ts`, `assignments.module.ts`,
`tests/tutor-assignments.spec.ts`; `apps/web/src/components/tutor/assignments/{dashboard,wizard}.tsx`,
`apps/web/src/app/tutor/assignments/{page.tsx,new/page.tsx}`, `apps/web/e2e/tutor-assignments.spec.ts`.

## Results (only what was executed)
| Check | Result |
|---|---|
| API unit tests (status derivation, scoping, independent counts) | PASS 8/8 |
| API + web `tsc --noEmit` | PASS |
| Playwright (API **mocked**): dashboard, filters, empty state, no-expertise block, 2-student create+publish payload, mobile | PASS 5/5 |
| Real-database E2E (tutor→Rahul/Amit→grade) | NOT RUN |
| Backend rejection of foreign course / unrelated student via HTTP | NOT RUN (covered by existing service guards; new 403 only unit-tested) |
| Parent permission, answer-key, regression suites | NOT RUN |
| Student page / grading centre changes | NOT DONE (existing pages unchanged) |
| Standalone (no-course) assignments | BLOCKED: needs `Assignment.courseId` nullable + `subjectId` migration, approval required |
| Per-assignment questions/difficulty/estimated time | BLOCKED: assignments have no question model; needs design + migration |
| Assignment AI assistance | NOT DONE: no paid calls without approval |
| Separate mockup docs, API matrix, data-model audit etc. | NOT WRITTEN; this file consolidates the audit |

Screenshots: `docs/evidence/EDU-ASSIGN-001/` (mocked data, not production).
Note: Playwright serves `next start`, so `npm run build` is required before re-running.
