# EDU-COURSE-004 — Entry Gate and Pre-Implementation Audit

**Date:** 2026-12-15

## 1. Entry gate: EDU-COURSE-003 — PASS (with stated limits)

Source: `docs/EDU-COURSE-003-FINAL-REPORT.md` and its evidence. The report's own rows:

| Required | EDU-COURSE-003 result |
|---|---|
| Real PostgreSQL integration | PASS (35 migrations, 261 tables, real HTTP) |
| Tutor draft creation and persistence | PASS (also survives app restart) |
| Tutor submission | PASS (after fixing D1–D3) |
| Super Admin review and approval | PASS (API); request-changes in a browser NOT TESTED |
| Approval and publication are separate | PASS (after D7, D8) |
| Student discovery restrictions | PASS |
| Tutor self-approval prevention | PASS |

These results were produced in the previous sprint, not re-run here. The one thing re-confirmed in this sprint is the part AI touches: in `course-ai.db.spec.ts` a tutor's attempt to approve their own course is refused (403/404) and a course stays `DRAFT` after generation.

Known limits carried over, none of which block this sprint: no tutor screen for changes-requested feedback; ARCHIVED visibility and browser enrolment untested.

## 2. What already existed

| Area | Finding | Decision |
|---|---|---|
| AI provider code | None. No LLM SDK in `package.json`; no AI module, endpoint, prompt or env variable in the API. | Build one abstraction. |
| Credentials | No AI key variable in `services/api/.env.example`. The deployed `.env` was only searched by variable name for `COURSE_AI_*/AI_*/ANTHROPIC*/OPENAI*`; no matches. | Live AI is **BLOCKED** (nothing to call). |
| Builder AI panel | `builder.tsx` had a static box listing eight buttons that only printed "unavailable". | Replaced by a working panel. Same `<aside>` location. |
| Course structures | `Course`, `CourseVersion`, `CourseModule`, `CourseLesson`, `LessonContentBlock`, `AcademicUnit`/`LearningObjective` already hold everything the builder produces. | Reused. **No schema change.** |
| Ownership | `tutorCourseIds()` and `TutorSubjectExpertise` | Reused for authorisation. |
| Save path | `POST /tutors/me/courses` (creates DRAFT, writes modules/lessons/content blocks) | Reused. AI has no save endpoint. |
| Review/publish | `POST /tutors/me/courses/:id/submit`, `/content/:id/approve`, admin publish | Untouched. |
| Audit | `content_audit_logs` (`entity_type`, `entity_id uuid`, `details jsonb`) | Reused for generation records. |
| Validation utilities | `class-validator` DTOs and the global `ValidationPipe` (whitelist + forbidNonWhitelisted) | Reused. No schema library in the repo, so response validators are plain TypeScript. |
| Readiness rules | `readinessIssues()` needs description ≥ 20 chars, a module, and a lesson with content | Lesson content drafts are written into the lesson text so accepted lessons satisfy it. |

## 3. Gaps that shaped the design

1. **The builder is create-only.** It POSTs a whole new course on *Save Draft*; there is no edit-in-place for an existing course in this screen. So "accept" fills the builder's local state, and the existing Save Draft persists it. Pressing Save Draft twice in one session creates a second course. That is existing behaviour (not changed here) and is listed as a remaining item.
2. **No question store for tutors in the builder.** Assessment persistence lives in the Assessment module, which this sprint was told not to duplicate. Accepted practice questions are therefore kept in the builder for review and are **not saved**; the UI says so.
3. **`content_audit_logs.entity_id` is a non-null uuid.** Before a course exists, generation is recorded against the tutor's user id (`entity_type = 'TUTOR'`); once a course exists, against the course.
