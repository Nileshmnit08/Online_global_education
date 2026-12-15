# EDU-COURSE-002 — E2E Test Results

**Sprint:** EDU-COURSE-002  
**Date:** 2026-12-15  
**Test File:** `apps/web/e2e/tutor-course-builder.spec.ts`

## Execution Summary

Command executed:
```powershell
Set-Location apps/web; npx.cmd playwright test e2e/tutor-course-builder.spec.ts --reporter=list
```

- **Result:** `4 passed (9.5s)` (API routes mocked via `page.route('**/api/v1/**')` because live PostgreSQL connectivity is blocked locally).
- **Cases Passed:**
  1. `tutor dashboard shows Create New Course CTA and empty state, and opens builder`
  2. `tutor with missing expertise sees profile completion prompt`
  3. `tutor creates draft course under expertise, builds curriculum, saves draft, and submits for approval`
  4. `unauthenticated user cannot access /tutor/courses/new`

## Screenshot Evidence (`docs/evidence/EDU-COURSE-002/`)

- `tutor-dashboard-create-course.png`
- `expertise-selection.png`
- `missing-expertise.png`
- `course-builder-curriculum.png`
- `course-preview-submit.png`

## Blocked Live-Backend Scenarios

- **Live DB / Admin Queue / AI Generation E2E:** `BLOCKED` locally due to invalid PostgreSQL credentials in `services/api/.env` and unconfigured AI provider.
