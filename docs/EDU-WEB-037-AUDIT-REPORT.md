# EDU-WEB-037 — Phase 1 audit: tutor profile, settings and notifications

Audit date: 2026-12-15. State audited: the local working tree before any EDU-WEB-037 change.

## How this was checked

- Code read from page to database for all six routes.
- The built API run against a **throwaway local PostgreSQL** behind a TCP proxy adding 75 ms each way (150 ms round trip), with the pool settings the local `services/api/.env` uses (`pgbouncer=true&connection_limit=1`).
- Read-only unauthenticated requests to production. **No authenticated production check was made** (no tutor credentials, no live database access), so production behaviour of signed-in routes is BLOCKED, and the numbers below are a reproduction, not production measurements.

## Production facts observed

| Observation | Value |
|---|---|
| `GET /api/v1/health` (1 query) | 200, about 1.2–1.4 s |
| Routes rejected before any query (401) | about 0.43 s |
| API function region (`x-vercel-id`) | `iad1` (US East) |
| Database region (from the local `.env` host name) | `ap-northeast-1` (Tokyo) |
| `GET /academic/countries?limit=300` | **400 `limit must not be greater than 100`** |
| Fallback API host compiled into `main` (`apiUrl.ts`) | 404 `DEPLOYMENT_NOT_FOUND` (production sets `API_URL`, so it is not affected; previews without it are) |

## Reproduced request table (150 ms round trip, one connection)

| Route(s) | Request | Status | Time | DB messages |
|---|---|---|---|---|
| all | `GET /users/me/profile` | 200 | 4.7 s | 20 |
| profile, edit | `GET /tutors/me/profile` | 200 | 8.2 s | 39 |
| every page (header bell) | `GET /students/me/notifications` | 200 | 7.3 s | 34 |
| — | `GET /students/me/notifications/unread-count` | 200 | 5.8 s | 27 |
| settings | `GET /users/me/preferences` | 200 | 3.1 s | 14 |
| notification preferences | `GET /students/me/notification-preferences` | 200 | 3.1 s | 14 |
| security | `GET /identity/password/security-events` | 200 | 3.2 s | 14 |
| edit | `GET /academic/countries?limit=300` | **400** | 2.3 s | 10 |
| profile | `GET /tutors/me/courses` | 200 | 9.0 s | 43 |
| edit | `PUT /users/me/profile` | 200 | 3.1 s | 14 |
| edit | `PUT /tutors/me/profile` | 200 | 9.8 s | 47 |
| edit | `PUT /tutors/me/languages` | 200 | 6.3 s | 30 |
| notification preferences | `PUT /students/me/notification-preferences` | 200 | 6.6 s | 31 |
| profile page, all requests at once | 7 requests | **2 × 500** | 47 s | — |
| three tabs at once | 21 requests | **16 × 500** | 47 s | — |

Backend exception for every 500: `Timed out fetching a new connection from the connection pool (timeout: 10, connection limit: 1)`. The browser shows this as "The service is unavailable right now". The browser also gives up after 15 s ("The server took too long to respond"), then retries once, which adds load.

All requests above reached the database and identified the tutor correctly from the token. No route takes a tutor ID from the browser.

## Findings

| # | Finding | Effect | Severity |
|---|---|---|---|
| F1 | API and database are on different continents; every round trip is slow | All reported slowness | Critical (configuration) |
| F2 | One database connection per instance; concurrent requests queue and time out at 10 s | "Service unavailable", failed saves | Critical (configuration + code) |
| F3 | Too many queries per request: notification sync on every bell read, six separate profile reads, sequential writes | Makes F1/F2 worse | High |
| F4 | Too many requests per page: full inbox for a badge, duplicate `/users/me/profile`, learner analytics fetched only to list subjects, retry after a timeout | Makes F2 worse | High |
| F5 | Pool timeout reported as a generic 500 | Unexplained errors, hard to diagnose | Medium |
| F6 | Countries requested with a limit the API rejects | Country list never loads | Medium |
| F7 | No way for a signed-in tutor to change their password; the reset link goes to a mock e-mail sender | Password cannot be changed at all | High |
| F8 | `/tutors/me/*` profile routes have no role check: any signed-in student or parent can create and edit a tutor profile of their own | Authorization gap (own data only) | High |
| F9 | Teaching languages and categories are deleted then re-created without a transaction | A failure part-way loses saved data | High |
| F10 | Time zones are not validated by the API; cleared optional fields are stored as empty text | Bad data accepted | Low |
| F11 | Account settings says you can choose which messages e-mail you; no e-mail channel exists | False claim | Medium |
| F12 | Edit forms have no cancel/reset | Missing requested action | Low |
| F13 | Rate limiting keys on the proxy's address, so users share buckets | Possible false "Too many attempts" | Medium (not changed: platform-wide) |
| F14 | Browser requests are not cancelled when the page is left | Wasted load | Low |

## Six-route status matrix (before changes)

PASS = works locally with a near database; FAIL = defect; BLOCKED = cannot work or cannot be checked.

| Route / feature | Status | Why |
|---|---|---|
| **/tutor/profile** | | |
| Overview, personal, professional, completeness, verification status | FAIL | F1–F5: 500s and time-outs under real latency |
| Qualifications and experience shown | PASS | |
| Subjects / expertise | FAIL | Needs one course and one analytics request per course (F4) |
| **/tutor/profile/edit** | | |
| Edit personal | FAIL | F6; slow |
| Edit professional, save | FAIL | 9.8 s before time-outs (F3) |
| Qualifications add/edit/remove | PASS | Slow |
| Teaching languages | FAIL | F9 |
| Experience entries | BLOCKED | No editor on the page; only the "years" figure can be edited |
| Subjects / expertise editing | BLOCKED | Not offered; page says so |
| Profile photo | BLOCKED | Not supported for tutors; page says so |
| Cancel | FAIL | F12 |
| **/tutor/settings** | | |
| Language, time zone, date format | PASS | Saved and re-read; language/date format are stored only, and the page says so |
| E-mail wording | FAIL | F11 |
| Privacy | BLOCKED | No backend; marked unavailable |
| **/tutor/settings/security** | | |
| Account details, sign out, sign out everywhere, security events | PASS | |
| Change password | FAIL | F7 |
| Per-session list and revoke | BLOCKED | No backend for it |
| **/tutor/notifications** | | |
| List, unread count, read/unread, mark all, navigation, paging | FAIL | Works with a near database; F1–F3 under real latency |
| **/tutor/settings/notifications** | | |
| In-app switches: load, save, persist, enforced | PASS | Slow |
| E-mail, push | BLOCKED | No provider; marked not available |
| **All six** | | |
| Server-side role restriction | FAIL | F8 |

## Found during implementation (after the audit above was written)

| # | Finding | Effect | Severity |
|---|---|---|---|
| F15 | `tutor_qualifications` and `tutor_experience` still have foreign keys to the legacy `tutors` table; the API stores `tutor_profiles` ids | **Every** add of a qualification or experience entry fails with 500 | Critical |
| F16 | The API has experience routes but the edit page had no experience editor (and no delete route) | Experience could not be managed | Medium |

This changes the matrix above: "Qualifications add/edit/remove" and "Qualifications and experience shown" were marked PASS from code reading. Against the real schema, adding a qualification was **FAIL**. The unit tests had hidden it (their in-memory stand-in has no foreign keys), and an earlier sprint's browser-test seed had inserted rows into the old `tutors` table to get past it.
