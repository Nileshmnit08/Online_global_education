# EDU-025 — Tutor Registration, Professional Profile & Onboarding Report

**Sprint:** EDU-025  
**Module:** `services/api/src/modules/tutors/`  
**Migration:** [0018_edu025_tutor_onboarding_verification.sql](../../infra/database/migrations/0018_edu025_tutor_onboarding_verification.sql)

---

## 1. REST Endpoints

### Tutor Self-Service (`/api/v1/tutors/me/*`)

- `POST /api/v1/tutors/me/onboarding` — Initialise onboarding & categories
- `GET /api/v1/tutors/me/profile`, `PUT /api/v1/tutors/me/profile` — Professional profile & completion
- `GET/POST/PUT/DELETE /api/v1/tutors/me/qualifications` — Educational qualifications
- `GET/POST/PUT /api/v1/tutors/me/experience` — Teaching experience
- `GET/POST/DELETE /api/v1/tutors/me/expertise` — Academic Master Data expertise (deduplicated)
- `GET/PUT /api/v1/tutors/me/languages` — Teaching languages
- `POST/GET /api/v1/tutors/me/documents` — Private document references (validated MIME & size)
- `POST /api/v1/tutors/me/submit`, `GET /api/v1/tutors/me/verification-status` — Submit & track verification

### Admin Verification (`/api/v1/admin/tutors/*`)

- `GET /api/v1/admin/tutors/applications` — List applications
- `GET /api/v1/admin/tutors/:id/review` — Full application review bundle
- `POST /api/v1/admin/tutors/:id/approve`, `reject`, `request-information`, `suspend`
- `GET /api/v1/admin/tutors/:id/verification-history` — Review audit trail

---

## 2. Security & Pending Live Verification

- **Separation of Completion & Verification:** Profile completion percentage never grants `APPROVED` status; only authorised admins can approve/reject/suspend.
- **Private Document Storage & Reviewer Notes:** Public URLs in `storageReference` are rejected (`400`); reviewer-only `reviewNotes` are omitted from tutor-facing `verification-status`.
- **Pending Live Verification:** Applying `0018_edu025_tutor_onboarding_verification.sql` against live Supabase/PostgreSQL and staging UI sign-off remain pending.
