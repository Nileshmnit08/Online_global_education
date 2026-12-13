# EDU-WEB-014 — Tutor Profile, Account Settings & Notification Center

**Status: NOT COMPLETE.** All six pages are built, use real API data and pass their tests. Four requirements cannot be met because the backend has no endpoint for them (change password, session list, profile photo display, tutor-specific notification events). Two backend defects found during probing also need a decision. Nothing is committed from this sprint; no migration was written or applied; the live database was not touched.

## 1. Pages (all in the Tutor Portal, with a shared section tab bar)

| Page | Route | Notes |
|---|---|---|
| Tutor Profile | `/tutor/profile` | Personal, teaching and qualification details; profile status card |
| Edit Profile | `/tutor/profile/edit` | Personal info, professional info, teaching languages, qualifications |
| Account Settings | `/tutor/settings` | Language, time zone, date format; communication link; privacy |
| Security Settings | `/tutor/settings/security` | Account details, recovery link, sessions, sign-out |
| Notification Center | `/tutor/notifications` | Existing shared centre, now tutor-worded, with safe links |
| Notification Preferences | `/tutor/settings/notifications` | Tutor categories × channels |

The header bell (with unread count) already linked to `/tutor/notifications` and still does.

## 2. Files

Created: `src/lib/tutorAccount.ts`, `src/hooks/tutorAccount.ts`, `src/components/tutor/account/{shared,edit,settings}.tsx`, pages `profile/edit`, `settings`, `settings/security`, `settings/notifications`, `tests/tutorAccount.test.ts`, `e2e/tutor-account.spec.ts`, `e2e/tutor-account-seeded.spec.ts`, screenshots `edu-web-014-*`.
Modified: `profile/page.tsx`, `notifications/page.tsx`, `components/tutor/profile.tsx` (status card, name, language, link to Edit profile), `components/account/settings.tsx` (matrix now takes categories and labels; student behaviour unchanged), `components/account/notifications.tsx` (optional empty text and link), `lib/account.ts` (optional category list), `lib/tutor.ts`, `hooks/tutor.ts` (types), `e2e/tutor-seeded.spec.ts` (Edit profile now links to `/tutor/profile/edit`).

## 3. Existing APIs reused (no new endpoints, no migrations)

| Purpose | Route |
|---|---|
| Tutor profile bundle, update | `GET/PUT /tutors/me/profile` |
| Qualifications | `POST /tutors/me/qualifications`, `PUT/DELETE …/:id` |
| Teaching languages | `PUT /tutors/me/languages` |
| Name, country, language, contact status | `GET/PUT /users/me/profile` |
| Language, time zone, date format | `GET/PUT /users/me/preferences` |
| Notifications | `GET /students/me/notifications`, `POST …/:id/read`, `…/:id/unread`, `POST …/read-all` |
| Notification preferences | `GET/PUT /students/me/notification-preferences` |
| Security | `GET /identity/password/security-events`, `POST /identity/logout-all` |

The notification routes are named `/students/me/…` but have no role guard and are keyed by the token's user, so they serve tutors. Verified: a tutor sees only their own.

## 4. What is editable, and what is not

Editable (matches the API's DTOs and limits): display name, headline, biography, city, time zone, current role, organisation, years of experience, languages, pending qualifications, first/last name, country, preferred language.
Admin-controlled and not offered: verification status, qualification verification, profile status, roles. An admin-approved qualification is shown read-only (no edit or remove). Email and mobile are shown, not editable. Profile completion is the platform's figure (`completion.percentage` and its missing items), never computed or hard-coded in the browser.

## 5. Backend probe results (throwaway database)

Confirmed good: anonymous 401 on every route; a tutor cannot read or touch another tutor's notifications (403); another tutor's qualification edit and delete are 403; the profile PUT rejects `verificationStatus`, `profileStatus`, `profileCompletionPercentage`, `userId` and unknown fields (400); `experienceYears` outside 0–80 and over-long text are 400; the notification preference for SECURITY cannot be disabled (400); unknown category or channel is 400; read, unread and read-all persist and read-all leaves other users alone; archived notifications are not listed.

## 6. Gaps and defects (not worked around)

1. **No change-password endpoint** (`/identity/change-password` and `/identity/password/change` are 404). The page says so and offers the existing recovery flow. No password form exists and no password is stored anywhere.
2. **No session list.** Only “sign out of all devices” exists, behind a confirmation.
3. **Tutor profile photo cannot be shown.** The tutor profile exposes only a free-text `profilePhotoReference`; the upload route returns a 15-minute URL and no later endpoint returns one. The page says photo changes are unavailable and uses initials.
4. **No tutor notification events.** Only verification updates have a producer; nothing creates enrolment, submission, class, question or review notifications, and no notification in the code sets a link. The category table is therefore the platform's (assignments, live classes, messages, academic, announcements, platform); no promise is made for events that do not exist. Links are followed only if the API supplies an in-portal `/tutor/…` path.
5. **Push and SMS are not live.** Push is shown as not available; email choices are stored but email delivery is not connected.
6. **Two stores for the same preferences.** `user_preferences` also holds `notification_email/push/sms` flags, separate from the per-category rows used here.
7. **Legacy foreign keys (serious).** On a database built from the repo migrations, `tutor_qualifications`, `tutor_experience` and `tutor_reviews` (and courses, assignments, availability, live classes) still reference the legacy `tutors(id)`, while the API writes a tutor profile id. `POST /tutors/me/qualifications` returned **500** until a matching `tutors` row was added to the test data. Please check live Supabase (read-only SQL below) before relying on qualification or review writes there.
8. **Any account can create a tutor profile.** `GET/PUT /tutors/me/profile` returned 200 for a student token and created a profile (the service creates one on demand). No `@Roles` guard (the existing G2 gap).
9. **Weak server validation:** a blank display name, an invalid time zone (`Mars/Base`, also in user preferences) and an external-URL photo reference are all accepted; two primary languages are accepted and a duplicate language code gives a 500. The page validates these before sending.
10. **Approved qualifications are editable and deletable by the tutor on the server** (verification status is not reset on edit). The page hides edit and delete for approved ones, but the API does not enforce it.
11. Ownership failures on notifications are 403, not 404, so they confirm an id exists.

Read-only check for item 7 on live Supabase:

```sql
select conrelid::regclass as tbl, pg_get_constraintdef(oid) as def
from pg_constraint
where contype = 'f' and confrelid = 'public.tutors'::regclass
  and conrelid::regclass::text in ('tutor_qualifications','tutor_experience','tutor_reviews');
```

## 7. Test results

- `tsc --noEmit`: exit 0. Production build: succeeds, all routes present.
- Vitest: 255 pass (13 new in `tests/tutorAccount.test.ts`: validation limits, patches contain only editable fields, qualification lock, languages, link safety, categories).
- Mocked Playwright `e2e/tutor-account.spec.ts`: 30 pass (profile data and completion, only changed fields sent, save shown after API answers and persists on reload, validation, rejected save, personal info, languages, qualifications with confirmation, admin-controlled items, preferences persist, security, notification filters and counts, read and read-all after confirmation, failed read, safe links, empty and failed states, preferences, mobile overflow on all six pages).
- Full mocked suite: 401 pass, 83 skipped, 0 failed.
- Seeded real-API `e2e/tutor-account-seeded.spec.ts`: 8 of 8 pass; in the last full run one test (second tutor) failed once with “We could not check your session” (login throttling) and passed alone, twice. Fixtures are synthetic (`SEEDED-TEST`), throwaway database only.
- Regression on fresh databases, run one suite at a time: tutor-seeded 9/9 (after updating its Edit profile link expectation), tutor-courses 7/7, student-seeded 7/7, account-seeded (student) 9/9, reviews 7/7, students 7/7, schedule 6/6. Running several suites back to back on one database fails from login throttling, not from the code.
- Secrets scan of the production bundle: 111 files, 0 hits.

## 8. Screenshots

`docs/frontend/screenshots/edu-web-014-{profile,edit-profile,settings,security,notifications,notification-preferences}-{desktop,mobile}.png`.

## 9. Build and deployment

Production build passes locally. Nothing deployed. The throwaway replica was stopped; ports 3000, 3001 and 55436 are free.

## 10. Acceptance status

Met: six pages integrated; real data; permitted changes persist; account preferences work; notification centre and preferences use real data; authorisation and validation tests pass; no mock data in production flows; no existing tutor feature broken.
Not met, blocked by the backend: change password, session management, profile photo, tutor-event notifications, privacy controls.

Next sprint EDU-WEB-015 (Parent Portal) is not started.
