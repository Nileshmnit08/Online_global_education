# EDU-WEB-007 — Student Profile, Account Settings & Notification Center

**Status: NOT COMPLETE.** The student-side screens are built and verified against the real API on a disposable database. Four requirements cannot be met without backend work, and the sprint rules say to document those instead of inventing them: durable profile photos, in-session password change, session listing, and notification destinations. Nothing was committed. No migration, `prisma db push` or reset was run. No live Supabase data was touched. All browser runs used a throwaway embedded PostgreSQL.

## 1. Prerequisites (§2)

EDU-WEB-001–004 are built and tested. EDU-WEB-005 and EDU-WEB-006 are themselves NOT COMPLETE because of backend gaps; they are documented in their reports and none of those gaps blocks this sprint. Profile, preferences, notification and identity APIs exist. File storage exists only as an in-memory mock (see gap G1).

## 2. What was built

| Route | Content |
|---|---|
| `/student/profile` | `StudentProfileCard`, personal information, `AcademicInformation` (real fields only; unavailable ones read "Not provided") |
| `/student/profile/edit` | `ProfilePhotoUpload` plus `ProfileInformationForm` |
| `/student/settings` | `AccountSettings` link hub; privacy shown as "No privacy controls are available yet" |
| `/student/settings/preferences` | `PreferenceSettings`: general (language, time zone, date format), learning (format, study time); theme shown as unavailable |
| `/student/settings/notifications` | `NotificationPreferences`: email per category; in-app always on; push "not available"; Security locked on |
| `/student/settings/security` | `SecuritySettings` plus `ActiveSessions`: email/mobile and verification, password-security events, sign out, sign out of all devices (confirmed) |
| `/student/notifications` | `NotificationCenter`, `NotificationCard`, `NotificationFilters` (category, read/unread, load more, mark read/unread, mark all) |

Sidebar now has Notifications, My Profile and Settings. Code is in `apps/web/src/{lib,hooks,components/account,app/student}`. The old legacy student settings/notifications pages are no longer routed.

Behaviour decisions, all driven by what the backend actually does:

- Edit sends only changed fields from the seven the API accepts. Success is shown only after a 200. Email, mobile, roles, student ID and status are read-only.
- Client-side validation covers what the server does not: empty name, invalid time zone, future date of birth, and country code format.
- Unsaved-change guard on tab close and in-app links.
- A cleared optional field cannot be erased server-side. The form warns and omits it.
- Photo: MIME and extension must agree and the file must be at most 5 MB. The image is centre-cropped and re-encoded to a JPEG of at most 60 KB, because the real request limit is about 100 KB (G1). It is previewed, and explicit Save and Remove actions are provided.
- Notification "Open" expands the card and marks it read, because no notification has a destination (G4).
- Change password points to the existing forgot/reset flow. No in-session form exists, because there is no endpoint.

## 3. API mapping (§11)

Envelope is `{data, meta, error}` under `/api/v1`. Auth is a bearer access token. "Self" means the user id is taken from the token.

| Purpose | Method + route | Request | Response | Authorization | Validation / errors |
|---|---|---|---|---|---|
| Read profile | GET `/students/me/profile` | – | `{userId,email,mobileNumber,emailVerified,mobileVerified,commonProfile,studentProfile,learningPreferences,profileCompletion}` | Self, STUDENT | 401 no token; 403 for another student or a tutor by id |
| Update profile | PUT `/students/me/profile` | `{firstName,lastName,dateOfBirth,countryCode,city,preferredLanguage,timezone}` (all optional) | updated profile | Self | Any other field → 400 "Validation failed"; roles/email/mobile unchanged; empty or invalid values accepted (G6) |
| Display name | PUT `/users/me/profile` | `{displayName}` | profile | Self | used to keep the header name in step |
| Photo upload | POST `/users/me/profile-photo` | `{mimeType: image/jpeg|png|webp, contentBase64}` | `{profilePhotoId,…}` | Self | Wrong MIME or signature → 400; oversize body → 500 (G1) |
| Photo remove | DELETE `/users/me/profile-photo` | – | ok | Self | – |
| General prefs | GET/PUT `/users/me/preferences` | `{language,timezone,dateFormat}` | same | Self | – |
| Learning prefs | GET/PUT `/students/me/learning-preferences` | `{preferredLearningFormat: VIDEO|LIVE|READING|HYBRID, preferredStudyTime: MORNING|AFTERNOON|EVENING|WEEKEND}` | same | Self | Bad enum → 400 |
| List notifications | GET `/students/me/notifications` | optional `category`, `unreadOnly` | `{notifications,unreadCount}` | Self | Unpaginated (G3); `unreadOnly=false` returns only unread, so filtering is client-side (G3) |
| Mark read/unread/archive | POST `/students/me/notifications/:id/read|unread|archive` | – | notification | Owner only | Another student's id → 403 |
| Mark all read | POST `/students/me/notifications/read-all` | – | `{updatedCount,unreadCount}` | Self | Does not touch others' rows |
| Notification prefs | GET/PUT `/students/me/notification-preferences` | `{preferences:[{notificationCategory,channel IN_APP|PUSH|EMAIL,enabled,quietHoursStart?,quietHoursEnd?,timezone}]}` | same | Self | SECURITY cannot be disabled → 400; unknown category → 400; no stored row means enabled |
| Sign out | POST `/identity/logout` | – | ok | Session | – |
| Sign out all | POST `/identity/logout-all` | – | ok | Session | Revokes every session including the current one |
| Password recovery | POST `/identity/password/forgot`, `/reset` (+ OTP routes) | email / token | ok | Public | Reset revokes all sessions |
| Security events | GET `/identity/password/security-events` | – | `[{eventType,ipAddress,userAgent,createdAt}]` | Self | – |
| Verification | GET `/identity/verify/status` | – | email/mobile verified-at | Self | – |
| Academic context | GET `/students/me/academic-contexts` | – | pathway/level names; academic year and institution ids only | Self | – |
| Countries | GET `/academic/countries` | – | paginated `{isoCode2,name}` | Auth | – |

No endpoint names were invented. Endpoints that were guessed and probed returned 404 (sessions, change-password) and are listed in G5.

## 4. Backend gap report (§11) and smallest safe additions

| # | Gap (verified on the live API) | Effect on the UI | Smallest safe addition |
|---|---|---|---|
| G1 | Users module binds `MockStorageAdapter` (in-memory, fake CDN host, `isPrivate:false`). The profile read returns only `profilePhotoId`, with no URL. The real request body limit is about 100 KB (70 KB → 201, 75 KB → 500) despite the documented 5 MB. | Photo saves are not durable; the avatar can never show the photo; the UI reduces to ≤60 KB and says so | Bind the real private-bucket adapter (needs approval, no new public bucket); add a signed-URL read; raise the JSON body limit for this route or switch to multipart |
| G2 | Notification booleans in `user_preferences` are never enforced and duplicate `notification_preferences`; IN_APP is not gated by preference; quiet hours are stored but unused; email and push providers are mocks | Only Email per category is offered; in-app always on; push "not available" | Pick one preference store; wire dispatch to it; connect real providers |
| G3 | Notification list is unbounded and unpaginated; `unreadOnly=false` is parsed as true; seeded category `SYSTEM` is rejected as a filter | Filtering and "load more" are client-side | Add `limit/cursor`; fix the boolean transform; align the category enum with stored data |
| G4 | Only tutor communication and tutor-side events produce notifications; none set `deepLinkType/Reference` | No assignment, exam or live-class notifications; no destinations; "Open" only expands | Emit from assignment/exam/live-class services with deep links |
| G5 | No change-password endpoint; no session list or revoke-other-sessions; `logout-all` also ends the current session; no last-login field | Password via forgot flow; sessions shown as unavailable; "last sign-in: not recorded" | Add change-password (current + new), session list/revoke, `lastLoginAt` |
| G6 | Student PUT accepts empty first name, invalid time zone and future DOB; cannot clear a saved value; does not update `displayName`; `GET /students/me/profile` creates a row (a read that writes) | Client validation and displayName sync are workarounds | Server-side validators; allow null to clear; update displayName; separate create from read |
| G7 | No email/mobile change endpoint; no address field (city only); institution and academic year have ids but no names; no theme or privacy preference | Read-only email/mobile; no address or privacy controls; names shown as "On file" or "Not provided" | Add only if the product needs them |

Recommendation: a short backend sprint for G1, G5 and G4. Those unblock the photo, password/session and notification-destination requirements.

## 5. Security results

- Unauthenticated profile and notification calls return 401. Another student's profile or notification returns 403 (live probe and UI error test).
- Student A's notifications and profile never appear for student B (seeded browser test).
- The PUT body never contains email, mobile, role, student code or status (mocked test asserts it).
- No password is held in state beyond the request, and nothing is logged. There is no password field on these pages.
- `.next/static` scan: 63 files checked against the `DATABASE_URL`, `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values; 0 files contain any of them. No service-role key is used in the browser.
- Expired session: a 401 sends the student to `/login` (mocked test). After "sign out of all devices", the profile URL redirects to `/login?next=…` (seeded test).
- Live probe `verify-account.js`: 42 checks passed and 5 failed. The 5 failures are the backend defects above (photo URL, 1.5 MB and 3.5 MB photo → 500, `unreadOnly=false`, mock host); none is an app defect.

## 6. Test results

| Check | Result |
|---|---|
| `tsc --noEmit` | exit 0 |
| Unit (vitest) | 138/138 (20 new account tests) |
| Production build | compiled; all 7 new routes listed |
| Mocked browser suite | 159/159 (35 new `student account` tests, including no horizontal overflow at 360/768/1280 for every route) |
| `account-seeded` (real API) | 9/9 |
| `student-seeded` | 7/7 |
| `exam-seeded` | 4/4 |
| `real-api` | passes after updating the registration test to the renamed "My Profile" link |
| `analytics-seeded` | 2/2 on fresh data. It fails 10% vs 15% if run after `student-seeded`, because that suite completes a lesson. This is a run-order dependency, not a defect. Order: account → analytics → student → exam. |

Notes:

- Seeded suites must be run against a fresh throwaway database, spaced about 70 s apart (refresh rate limit), with the account suite first.
- Two existing e2e assertions changed with this sprint: the bell label (`Notifications, 1 unread`) and the legacy "Profile & Settings" link.
- Not covered by a real-API test: duplicate email/mobile conflicts, because no change endpoint exists. A 409 is handled in the UI and covered by a mocked test.

## 7. Screenshots

`docs/frontend/screenshots/edu-web-007-{profile,edit,photo,settings,preferences,notification-preferences,notifications,security}-{desktop,mobile}.png`. Desktop is 1440 px, mobile 390 px, with no overflow on mobile.

## 8. Definition of done

- [x] Profile view, edit, validation, saving and failure states
- [x] Preferences and notification preferences persisted through verified APIs
- [x] Notification centre: list, read, read-all, filters, load more
- [x] Authorization and isolation tests; responsive checks; TypeScript, tests and build green
- [ ] Profile picture persisted and displayed (G1)
- [ ] Change password in session, session list and revoke, last login (G5)
- [ ] Notification destinations and assignment/exam/live-class events (G4)
- [ ] Email/push delivery honouring preferences (G2)
- [ ] Privacy and theme settings (no backend; not invented)

## 9. Next sprint

EDU-WEB-008 (Tutor Portal Foundation). A backend sprint for G1, G4 and G5 is recommended first or alongside it.
