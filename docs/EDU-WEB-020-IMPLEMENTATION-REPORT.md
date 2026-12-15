# EDU-WEB-020 Implementation Report

**Status: PASS WITH LIMITATIONS.** Built and tested locally. Not committed, pushed, deployed or applied to the live database.

## What was built

| Area | Contents |
|---|---|
| Database | Migration `0031_certificates.sql`: `course_certificate_rules`, `certificates`, `certificate_events`; three matching Prisma models |
| API | `modules/certificates`: eligibility, issue, own list and details, PDF, achievements, public verification, admin list, search, history, revoke and course rules |
| Student | `/student/certificates` (list, what is still needed, collect), `/student/certificates/[id]`, `/student/achievements` |
| Public | `/verify-certificate/[certificateNumber]` |
| Admin | `/admin/certificates` (issued certificates and per-course rules) |
| Completion fix | Video watch time is credited no faster than real time (`learning-delivery.service.ts`) |
| Lesson page | Now says faster playback does not count |
| Dependencies | `pdfkit` 0.17 and its types. Version 0.21 was rejected: it loads an ES-module-only package and fails on Node versions without `require()` support for them |

## API endpoints

All new, under `/api/v1`. Existing authentication, roles and response format are reused.

| Endpoint | Who |
|---|---|
| `GET students/me/certificates`, `GET students/me/certificates/:id`, `GET .../:id/pdf` | Signed-in student, own only |
| `POST students/me/certificates/courses/:courseId` | Signed-in student |
| `GET students/me/achievements` | Signed-in student |
| `GET certificates/verify/:number` | Public |
| `GET admin/certificates` (search, course, status), `GET .../:id`, `POST .../:id/revoke` | Administrators |
| `GET admin/certificates/rules`, `PUT .../rules/:courseId` | Administrators |

## Files

New: `services/api/src/modules/certificates/`, `infra/database/migrations/0031_certificates.sql`, `apps/web/src/app/{student/certificates,student/achievements,admin/certificates,(public)/verify-certificate}`, `apps/web/src/components/certificates/`, `apps/web/src/lib/certificates.ts`, `apps/web/e2e/certificates*.spec.ts`.

Changed: `schema.prisma`, `app.module.ts`, `learning-delivery.service.ts` and its test, `services/api/package.json` and lock file, `.env.example`, web `lib/api.ts`, `lib/nav.ts`, the lesson page and `lesson-player-seeded.spec.ts`.

## How a certificate is earned

1. An administrator switches the course on and names at least one examination, and optionally assignments.
2. The student is enrolled, has a name on their profile, has completed every mandatory lesson of the published version, and has a released pass in each named item.
3. The student presses **Get certificate**. The server checks again and issues it. There is no manual approval step.

Name and course title are copied at issue, so later edits do not change a certificate.

## Before releasing

Order matters: **pushing to `main` deploys the web app and API immediately.**

1. Apply migration 0030 (if not yet applied) and then 0031 to the live database. Without 0031 the certificate and achievement screens fail.
2. Set `PUBLIC_WEB_URL` on the API to the web app's public address. It is printed on every PDF; otherwise the first `CORS_ORIGINS` entry is used.
3. After deploying, download one certificate on the live site. PDF generation has not been run on Vercel, and `pdfkit` reads font files from disk at run time.

## Limitations

- **Latin characters only on the PDF.** A name in another script (for example Devanagari) cannot be printed; the student is asked to write it in Latin letters.
- **No re-issue after revocation.** A corrected certificate would need a new approved rule.
- A user or course that has a certificate cannot be deleted from the database.
- An assignment with no passing marks counts as passed once any evaluation is released.
- The admin list shows the newest 200 matches, without paging.
- **Students watching faster than normal speed, or offline and synchronising later, are credited only for the real time elapsed** and may need to replay part of a video.
- Achievements counts passed examinations, not passed assignments.
- No tutor, institution or signatory is shown: there is no record to take them from.

## Screenshots

In [docs/frontend/screenshots](frontend/screenshots), named `edu-web-020-*`, each in desktop and mobile: admin rules, requirements, ready to collect, my certificates, certificate details, achievements, valid and revoked verification, admin list, admin revocation, revoked certificate.
