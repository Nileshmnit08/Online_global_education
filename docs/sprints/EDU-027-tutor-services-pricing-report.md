# EDU-027 — Tutor Teaching Preferences, Session Types, Pricing & Service Configuration Report

**Sprint:** EDU-027  
**Module:** `services/api/src/modules/tutors/services/`  
**Migration:** [0020_edu027_tutor_services_pricing.sql](../../infra/database/migrations/0020_edu027_tutor_services_pricing.sql)

---

## 1. REST Endpoints

### Tutor Services (`/api/v1/tutors/me/services/*`)

- `GET/POST /api/v1/tutors/me/services` — List & create services
- `GET/PUT/DELETE /api/v1/tutors/me/services/:id` — Service details, update & archive draft
- `POST /api/v1/tutors/me/services/:id/publish`, `deactivate` — Submit for approval & deactivate
- `GET/POST /api/v1/tutors/me/services/:id/pricing` — Versioned pricing in integer minor units
- `PUT /api/v1/tutors/me/services/:id/capacity`, `durations`, `languages` — Capacity, duration & language settings

### Admin Publication Review (`/api/v1/admin/tutor-services/*`)

- `GET /api/v1/admin/tutor-services`, `GET /:id`
- `POST /api/v1/admin/tutor-services/:id/approve`, `reject`, `suspend`

---

## 2. Pricing & Business Rules

- **Minor-Unit Integer Pricing:** All monetary amounts use integer minor units (`amountMinor`, `pricePerStudentMinor`, `packagePriceMinor`) to eliminate floating-point rounding drift.
- **Versioned Pricing History:** Creating a new price supersedes the active version (`SUPERSEDED`) without mutating historical records.
- **Eligibility & Capacity:** Only `APPROVED` tutors with verified `tutor_subject_expertise` can create/publish services; `ONE_TO_ONE` services enforce `maximumStudents <= 1`; tutors cannot approve their own service (`403`).
- **Pending Live Verification:** Applying `0020_edu027_tutor_services_pricing.sql` against live Supabase/PostgreSQL and staging UI sign-off remain pending.
