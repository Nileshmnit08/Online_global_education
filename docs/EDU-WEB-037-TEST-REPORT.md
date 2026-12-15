# EDU-WEB-037 — Test report

Date: 2026-12-15. All tests ran locally against throwaway PostgreSQL databases built from `infra/database/migrations` (including `0035`) and synthetic accounts. **Nothing was tested signed in to production.**

## Results

| Check | Result |
|---|---|
| API type check | Clean |
| API tests (Jest, with database) | 92 suites, 386 tests passed |
| Web type check | Clean |
| Web unit tests (Vitest) | 345 passed, 2 skipped |
| API and web production builds | Succeeded |
| Browser tests, mocked API (all) | 532 passed, 179 skipped (the real-API specs) |
| `tutor-account.spec.ts` afterwards, with 5 new failure tests | 36 passed |
| Browser tests, real API, 27 suites | 175 passed, after two fixes below |

The first real-API run had one failure (student profile: the country field had become a dropdown) and the first mocked run one failure (a mock did not answer the badge's new address). Both were fixed. After the country change, the `account`, `tutor-account` and `student` suites and the whole mocked suite were run again; the other real-API suites had run just before it. `tutor-schedule-seeded` runs with one day-dependent assertion left out, as before this sprint.

New tests: `tutors/tests/tutor-account.db.spec.ts` (role checks, save and clear, atomic languages, qualification and experience ownership, preferences after a new sign-in, notification read state and cross-tutor denial, password change and guess limit); `global-exception.filter.spec.ts`; password, experience and failure-path browser tests.

## Six routes: status after the change (local)

| Route / feature | Status | Note |
|---|---|---|
| **/tutor/profile** | PASS | Speed in production depends on the proposals |
| **/tutor/profile/edit** | | |
| Personal, professional, languages, cancel | PASS | |
| Qualifications, experience | PASS locally; **FAIL in production until migration 0035** | |
| Subjects / expertise editing, profile photo | BLOCKED | Not supported |
| **/tutor/settings** | PASS | Privacy controls BLOCKED (no backend) |
| **/tutor/settings/security** | PASS | Per-device sessions BLOCKED (no backend) |
| **/tutor/notifications** | PASS | |
| **/tutor/settings/notifications** | PASS (in-app) | E-mail and push BLOCKED (no provider) |
| **Reliability in production (all six)** | **BLOCKED** | Needs the two configuration changes and a check on the live site |

## Forms audited and tested with the real API

| Form | Endpoint | Saved, then read back after reload |
|---|---|---|
| Personal information | `PUT /users/me/profile` | Yes |
| Professional information | `PUT /tutors/me/profile` | Yes |
| Teaching languages | `PUT /tutors/me/languages` | Yes |
| Qualifications | `POST/PUT/DELETE /tutors/me/qualifications` | Yes |
| Experience | `POST/PUT/DELETE /tutors/me/experience` | Yes |
| Account preferences | `PUT /users/me/preferences` | Yes |
| Change password | `POST /identity/password/change` | Old password rejected, new accepted |
| Notification preferences | `PUT /students/me/notification-preferences` | Yes |
| Mark read / all read | `POST /students/me/notifications/...` | Yes |

Also verified by test: a student is redirected from all six pages; a second tutor sees only their own data.

## General cases

| Case | Covered by |
|---|---|
| Time-out, lost connection, unavailable database, expired session, repeated clicks | `tutor-account.spec.ts`, on the professional form (the forms share the client and button) |
| Server error, rejected save, failed mark-as-read | `tutor-account.spec.ts` |
| Refresh and direct navigation | Real-API specs load each route directly and reload after saving |
| Slow database and one connection | Local delay proxy (audit and implementation reports) |

## Screenshots

`docs/frontend/screenshots/edu-web-037-{profile,edit-profile,settings,security,notifications,notification-preferences}-{desktop,mobile}.png`. In the desktop full-page captures the fixed sidebar appears part-way down; that comes from the capture.

## Not tested

- Anything signed in on production, and real latency there.
- Load beyond three simultaneous page loads.
- Other browsers than Edge.
