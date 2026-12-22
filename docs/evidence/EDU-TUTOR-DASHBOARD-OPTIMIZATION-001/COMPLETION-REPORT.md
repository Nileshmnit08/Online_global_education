# EDU-TUTOR-DASHBOARD-OPTIMIZATION-001: completion report

Status words used: PASS, FAIL, BLOCKED, NOT TESTED. Nothing is committed, pushed, deployed or migrated.

## 1. Owner decisions applied ("proceed with the recommended options")

| Decision | Applied |
|---|---|
| (a) Fee reminder | Reminder with **no amount**, from an approved template the tutor may edit. Outstanding-fee display is **BLOCKED**: no fee API or Prisma model exists (`invoices`/`payments` appear only in migration 0001). |
| (b) Delivery | In-app inbox (and push to registered devices). Email is reported as `NOT_CONFIGURED` to the tutor. Providers are mock/unconfigured. |
| (c) Collapse preference | `localStorage`, per signed-in user id. **No migration, no new table.** Not synced across devices. |
| (d) History | Rows of the existing `audit_logs` table (`entity_type = TUTOR_COMMUNICATION`). **No new table.** |

## 2. Gate and audit

- Standards files present; `ENG-QA-SCOPE-001.md` absent (the brief says "if present"): PASS, scope-based testing per the brief.
- Lint: **BLOCKED** (no ESLint config). Not claimed via typecheck.
- Reused, not duplicated: `NotificationsService.dispatchNotification` (idempotency key, preference check, delivery log), `student_guardian_relationships` / `guardian_consents` / `guardian_access_permissions`, `examination_results.published_at`, `tutorCourseIds` (tutor course ownership), `audit_logs`, existing classes and notifications APIs.

## 3. What changed

**API** (`services/api/src/modules/tutor-workspace/`)
- `tutor-comms.service.ts`, `dto/tutor-comms.dto.ts`; routes added to the existing controller (still `@Roles('TUTOR','TEACHER')`, `/tutors/me/...`):
  `GET communications/templates | recipients | published-results | history`, `POST communications/send` (10 requests per minute per user).
- Module imports `NotificationsModule`. No Prisma schema change, no SQL migration.

**Web** (`apps/web/src`)
- `components/tutor/dashboard.tsx` rewritten (header, five KPIs, Today's Classes tabs, To Do, Communication Centre, seven collapsible cards).
- New: `components/tutor/collapsible-card.tsx`, `components/tutor/communication-centre.tsx`, `lib/tutorDashboard.ts`.

## 4. Behaviour

- **Visible on load:** header (avatar, name, specialisation, verification, page finder, notifications, help, four quick actions), KPIs, Today's Classes, To Do, Communication Centre.
- **Collapsed by default, nothing requested until first opened:** My Courses, My Students, Student Performance Overview, Recent Enrolments, Recent Teaching Activity, Notifications & Announcements, Calendar. A card's body is mounted only while open: closing it cancels an in-flight request, and the answer stays cached (30 s fresh window) so reopening costs nothing. Each card has its own state, skeleton/empty/error/retry states and a refresh button, and its failure does not touch the others.
- **KPIs:** `…` while loading, `—` on failure, never zero for unknown. Classes Completed/Upcoming come from the existing class summary.
- **Today's Classes:** only the selected tab is requested. "This Week" has no API tab, so it takes the upcoming list (limit 50) and keeps the next seven days in the browser.
- **Communication Centre:** nothing is requested until an action (or Sent history) is opened.
  - Fee reminder: students selected from the tutor's own roster; text pre-filled from the template; `{student}` filled in; amounts refused in the browser and by the server.
  - Assessment report: lists only published results; the message is built on the server from the result (score, percentage, title) plus an optional tutor note. No answers, keys or private notes are read.
  - Custom notification: title, message, preview.
  - More than one student needs an explicit confirmation (browser and server).
  - Each send carries a client request id. A retry with nothing changed repeats the id (the server never notifies twice); editing anything makes a new id.

## 5. Security (server side, tested against a real PostgreSQL)

- Every student must be enrolled on a course the signed-in tutor teaches. One foreign id refuses the whole request (403) and nobody is notified (IDOR).
- A parent is addressed only with `access_status = ACTIVE`, a latest consent of `GRANTED`, and permission `RECEIVE_NOTIFICATIONS` (plus `VIEW_RESULTS` for a report). Anything else is skipped and the reason is recorded.
- A report uses only a result with `published_at` set, on a course the tutor teaches.
- Idempotency key = SHA-256 of tutor, request id, type, student, guardian. A repeat returns `ALREADY_SENT` and adds no second history row.
- Parent preferences are respected: a muted category is archived and shown as `SUPPRESSED_BY_PREFERENCE`.
- Limits: 50 students per request, 300 parent messages per tutor per 24 hours (429), 10 sends per minute.
- Tutors cannot read or change payments. No endpoint returns parent email, phone or ids of unlinked users.
- Audit per recipient: sender, recipient, category, related reference, channel, timestamp (row time), status, failure reason.

## 6. Tests run (scope-based)

| Check | Result |
|---|---|
| API typecheck | PASS |
| `tutor-comms.db.spec.ts` (new, real PostgreSQL): 11 tests covering delivery and audit, idempotency, IDOR, consent and link rules, bulk confirmation, no fee amounts, published-only results and permission, preference suppression, recipients without contact details, history privacy, daily limit | PASS 11/11 |
| `src/modules/tutor-workspace` (all 4 suites) | PASS 45/45 |
| `notifications/class-notifications.db.spec.ts` on a fresh DB | PASS 17/17 (fails only on a reused DB: "administrator already exists", environmental) |
| `tutors/tests/tutor-verification.db.spec.ts` on a fresh DB | FAIL 2 of 22. Both are in the tutor verification/admin-suspend behaviour. The tutors module has uncommitted changes from other sprints and I did not touch it, but I did not run it against a baseline, so the cause is not confirmed. |
| Web typecheck | PASS |
| Web Vitest, full suite | PASS 642, 2 skipped (deliberate), including 10 new in `tests/tutorDashboard.test.ts` |
| Web production build | PASS |
| Playwright (mocked API), 16 targeted tests: figures, empty states, failure states, lazy loading and request counts, per-card state and remembered preference, card failure isolation and retry, class tabs, four communication-centre flows, keyboard operation and no overflow with everything open at 360 px, no overflow at 360/768/1280 | PASS 16/16 (one is the screenshot test, gated by `E2E_EVIDENCE=1`) |
| Playwright `tutor portal` older tests: courses list, students list, profile, sidebar "Earnings is disabled" | FAIL (4). These pages were not changed. The Earnings test fails on its own first assertion (`aria-disabled`). I did not run them against a baseline, so I cannot say whether they failed before this sprint. |
| Lint | BLOCKED |
| Real browser to real API to database end to end | NOT TESTED. The browser tests use a mocked API; the API tests call the service layer against PostgreSQL. |
| HTTP route level (controller guard, 10/minute throttle, validation pipe) | NOT TESTED |
| Production, real Supabase, real email/push delivery | NOT TESTED / BLOCKED (providers are mocks) |
| Memory use | NOT TESTED. Only request counts were measured. |
| Accessibility audit with a screen reader or axe | NOT TESTED. Structure was built for it (heading buttons with `aria-expanded`/`aria-controls`, labelled form controls, tablist, live status) and keyboard operation is tested. |

## 7. Existing tests I changed

Three old dashboard tests in `apps/web/e2e/mocked.spec.ts` asserted the old layout. I rewrote them for the new one and kept their intent (figures from records, explained empty states, a failure shows `—` and never zero). One assertion changed meaning: **Published Courses and Draft Courses counters no longer exist** (the brief's KPI set replaced them). Their statuses are checked inside the My Courses card instead. The 403 error wording follows the shared error state ("Access restricted").

## 8. Limits and open points

1. Fee amounts: **BLOCKED** until a billing API exists. The Communication Centre states this plainly.
2. Email/SMS: **BLOCKED**; only in-app (and push if a device is registered).
3. Header search is a page finder (Students, Assignments, …). It does not search student data. A data search needs a separate API.
4. "This Week" is derived in the browser from the upcoming list, so more than 50 upcoming classes could be cut off.
5. Upload Material goes to My Courses: no standalone material page exists.
6. Collapse preferences are per browser, not per account.
7. The top bar bell and the header bell both exist; the header one is labelled "Open notifications".
8. History is read from `audit_logs`, which has no index on `(actor_user_id, entity_type)`. Fine for now; an index is a later proposal, **not applied**.
9. The dashboard still makes about seven requests on load (profile, unread count, courses, summary, class summary, today's classes; the to-do list reuses them).

## 9. Evidence

Screenshots in this folder: `01-desktop-collapsed.png`, `02-desktop-expanded.png`, `03-communication-fee-reminder.png`, `04-communication-sent.png`, `05-mobile.png` (mocked API).

## 10. Not done, awaiting your decision

Commit, push, deploy and any index or migration. The working tree also holds uncommitted work from other sprints (assignment upload, tutors module, admin-web removals), so a commit for this sprint should name only its files.
