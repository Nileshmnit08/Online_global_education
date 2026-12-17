# EDU-ADMIN-PERFORMANCE-UX-001 — UX Audit, Data Mapping & Evidence

## 1. Existing UX & Data Audit

- **Previous Implementation (`apps/web/src/components/admin-academic/records.tsx`, `AdminPerformance`)**:
  - Called only `GET /api/v1/admin/oversight/performance` (`{ items: CoursePerformance[] }`).
  - No page header, subtitle, last-updated timestamp, refresh action, or KPI summary cards.
  - Only a single un-debounced `Search by course` text input; no status filter, attention filter, sort, Clear All, or pagination.
  - Rendered three stacked tables (`Completion and progress`, `Assignment submissions`, `Examinations`) with raw text, no course links, and no empty state on the 2nd/3rd tables when search matched 0 courses.
  - No charts or actionable insights.

## 2. API & Data Mapping (Real Database-Backed Endpoints Only)

| Endpoint | Fields Used | Notes |
|---|---|---|
| `GET /api/v1/admin/oversight/performance` | `courseId`, `title`, `status`, `enrolled`, `completed`, `completionRate`, `averageProgress`, `assignments.*`, `examinations.*` | 5 parallel Prisma queries, no N+1. Does not accept date range, academic year, term, tutor, or student query params. |
| `GET /api/v1/admin/oversight/summary` | `students`, `tutors`, `courses` (`total`, `published`, `draft`), `activeEnrolments`, `completedCourses`, `pendingApprovals`, `pendingAssignmentReviews` | Parallel `count` / `findMany` queries. |

### Unsupported Filters (Documented Gap — Not Fabricated)
- Date range (`from`/`to`), Academic Year, Academic Term, and Tutor/Student dropdown filters are **not** supported by `AcademicOversightController.performance()` (`services/api/src/modules/academic-oversight/academic-oversight.module.ts`). Per Section 5 & Section 12, unsupported filters are not shown as fake controls; instead, a direct link to `/admin/academic-reports` is provided for date-filtered Student/Tutor/Course/At-Risk reporting.

## 3. Redesigned Information Architecture

1. **Header**: Title (`Performance Dashboard`), subtitle, `Last updated` timestamp, `Refresh` button, and `Detailed Reports` link (`/admin/academic-reports`).
2. **8 Summary KPI Cards**: Total Students, Total Tutors, Published Courses, Avg Course Progress, Completed Enrolments, Pending Evaluations, Exam Pass Rate (Released), Pending Course Approvals.
3. **Areas Requiring Attention**: Derived strictly from real data (submissions awaiting evaluation, evaluated-not-released results, active courses with zero completions, pending course approvals) with direct links.
4. **Category Tabs**: `Overview & Charts`, `Course Completion`, `Assignments`, `Examinations`.
5. **Visualizations**:
   - `CourseComparisonChart` (Top 6 enrolled courses: Completion Rate % vs Average Progress % with legend & tooltips).
   - `AssessmentPipelineChart` (Assignments & Examinations stage breakdown: Released, Evaluated Not Released, Awaiting Evaluation).
6. **Filter Bar & Table**: Debounced search (250ms), Publication Status filter, Attention filter, Sort selector, Clear All button, active count indicator, and 10-row pagination.

## 4. Test Evidence

- API type-check (`tsc --noEmit`): **PASS**
- Web type-check (`npm.cmd run typecheck`): **PASS**
- Focused web tests (`admin-performance.test.ts`, `oversight.test.ts`, `dashboard.test.ts`): **PASS** (3 files, 12/12 tests)
- Full web unit test suite (`npm.cmd test`): **PASS** (47 files / 498 tests passed; 1 file / 2 skipped [`apiUrl.live.test.ts`])
- Live browser / responsive screenshots: **NOT TESTED** (local/uncommitted build; no authenticated browser session).
