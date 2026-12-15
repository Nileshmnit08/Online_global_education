# EDU-COURSE-002 — Regression Results

**Sprint:** EDU-COURSE-002  
**Date:** 2026-12-15

## Frontend (`apps/web`)

- **Typecheck (`npm.cmd run typecheck`):** PASS (`tsc --noEmit`, exit code `0`).
- **Vitest (`npm.cmd test`):**
  - `30 passed | 1 skipped (31)` test files (`tests/apiUrl.live.test.ts` skipped).
  - `391 passed | 2 skipped (393)` tests.
- **Production Build (`npm.cmd run build`):** PASS (`next build`, exit code `0`, including `/tutor/courses`, `/tutor/courses/new`, `/tutor/dashboard`).

## Backend (`services/api`)

- **Jest (`course-admin` & `learning-content` suites):**
  - `4 passed`, `2 skipped` (DB suites skipped due to invalid local `DATABASE_URL` credentials).
  - `21 passed`, `11 skipped`, `32 total` tests.
- **API Build (`npm.cmd run build`):** PASS (`prisma generate && nest build`, exit code `0`).
