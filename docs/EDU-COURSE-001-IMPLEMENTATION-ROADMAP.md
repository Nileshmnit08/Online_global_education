# EDU-COURSE-001 — Implementation Roadmap & Test Coverage

**Date:** 2026-12-15

## 1. Test Coverage Audit (Stage 9)

### Executed Existing Course Tests (Verified Passing)
- **Web (`apps/web`):** `7` test files passed, **63 tests passed** (`courseAdmin.test.ts`, `course.test.ts`, `course-content.test.ts`, `discovery.test.ts`, `enrolment.test.ts`, `lesson.test.ts`, `teaching.test.ts`).
- **API (`services/api`):** **12 suites passed, 3 skipped** (`*.db.spec.ts` skipped without DB test flag); **40 tests passed, 15 skipped** (`course-admin.spec.ts`, `learning-content` unit/integration, `academic/courses`, `enrolments`, `course-version-progress.spec.ts`).

### Required 14 Scenarios Status
| # | Scenario | Status |
|---|---|---|
| 1 | Tutor creates draft course | **NOT RUN / MISSING** (No `POST /tutor/courses` endpoint yet) |
| 2–3 | Tutor edits own draft / blocked from other tutor's course | **PASS** (`learning-content.service.spec.ts`, `tutor-access.db.spec.ts` DB-gated) |
| 4 | Tutor submits course (`VERSION`) | **PASS** (`learning-content.integration.spec.ts`) |
| 5 | Admin sees submitted course (`GET /content/reviews`) | **PASS** (`learning-content.integration.spec.ts`) |
| 6–8 | Admin requests changes → Tutor sees feedback → Tutor resubmits | **NOT RUN / PARTIAL** (`CHANGES_REQUESTED` status & Tutor UI pending) |
| 9–10 | Admin approves → remains unpublished until explicit Publish | **PARTIAL** (Approval works; `publishCourseVersion` needs `APPROVED` gate) |
| 11–13 | Student cannot discover/enrol unpublished; can discover published | **PASS** (`enrolment.service.spec.ts`, `learning-content.service.spec.ts`) |
| 14 | Published course changes follow versioning rules | **PASS (Backend)** (`course-version-progress.spec.ts`, `createDraftVersion`) |

## 2. Recommended Next Sprints

1. **EDU-COURSE-002 — Tutor Course Builder & Submission Implementation:**
   - Add `POST /api/v1/tutor/courses` (draft-only + auto-link `TutorSubjectExpertise`), `CHANGES_REQUESTED` status, self-approval block, `APPROVED`-before-`PUBLISHED` gate, and Tutor My Courses + 7-step Builder UI.
2. **EDU-COURSE-003 — Admin Approval Centre & AI Assistant Integration:**
   - Add Admin Approval Queue & Review Details UI, notification hooks for tutor/admin decisions, and server-side advisory AI Course Assistant adapter.
