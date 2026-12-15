# EDU-COURSE-005 – Browser E2E results

Spec: `apps/web/e2e/course-content-real.spec.ts`. Real API (`dist/main.js`, `COURSE_AI_PROVIDER=simulated`), throwaway embedded PostgreSQL, `next start`, Edge. Gated by `E2E_REAL_API=1` and `E2E_COURSE_SEED`. Seed created accounts and a published course through the API.

Result: **6/6 pass** (the final run was split in two because the API rate-limits logins: five tests, then the mobile test a minute later).

1. Tutor dashboard shows modules, content-complete, Manage Content, Preview Course.
2. Tutor creates a draft copy, adds a module and two lessons, reorders, edits content with a link, rejects a `javascript:` link, adds a link material and attaches it, previews, submits for review.
3. Students still see v1; an administrator approves and publishes v2 (via API calls, not mocks).
4. Student sees the new structure, opens the lesson, Previous/Next, Mark Complete.
5. Access denied: not-enrolled student, other tutor, student on tutor pages.
6. Mobile 390 px: tutor curriculum and student lesson, no horizontal overflow.

Evidence screenshots (`docs/evidence/EDU-COURSE-005/`): 01 dashboard, 02 module created, 03 module with lessons, 04 lesson editor, 05 material attached, 06 preview (published version), 07 student structure, 08 student lesson, 09/09b access denied, 10/10b mobile. File upload cannot be shown: BLOCKED.
Not exercised in the browser: admin review UI for a version (used API for approve/publish).
