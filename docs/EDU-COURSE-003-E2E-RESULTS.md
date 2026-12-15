# EDU-COURSE-003 — Browser E2E against the real API

Stack: built API (`dist/main.js`) on `localhost:3000` against the throwaway database; web `npm run build` + `npm run start` on 3001 (proxies to the API); Microsoft Edge. **No mocking.**
Spec: `apps/web/e2e/course-lifecycle-real.spec.ts` (skipped unless `E2E_REAL_API=1` and `E2E_COURSE_SEED`).
Command: `$env:E2E_REAL_API='1'; $env:E2E_COURSE_SEED='<seed.json>'; npx playwright test e2e/course-lifecycle-real.spec.ts --workers=1`

| Test | Result |
|---|---|
| Tutor builds course, saves draft, submits for approval | PASS |
| Admin sees submission in queue, review panel, approves; Publish only after approval; approval does not publish | PASS |
| Approved-but-unpublished course invisible to a student in Explore | PASS |
| Admin publishes; Student A and C find it; A opens detail | PASS |
| Mobile (390px) admin list and student discovery | PASS |

Run in **two invocations** on one seed: the first passed test 1 and then the admin login did not redirect (login rate limit after many sign-ins); after 90 s tests 2–5 all passed (`playwright-real-lifecycle.log`, `…-part2.log`).
Screenshots (`docs/evidence/EDU-COURSE-003/`): 01 tutor creation, 02 saved draft, 03 submission confirmation, 04 admin queue, 05 review panel, 06 approved-not-published, 07 student cannot see, 08 published, 09 discovery, 10 detail, 11–12 mobile. Desktop width 1366 only for 01–10.
Not covered in the browser: request changes, tutor viewing feedback/resubmitting, student enrolment click-through, tablet width.
