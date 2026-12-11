# EDU-026 — Tutor Availability, Working Hours, Calendar & Scheduling Preferences Report

**Sprint:** EDU-026  
**Module:** `services/api/src/modules/tutors/availability/`  
**Migration:** [0019_edu026_tutor_availability_scheduling.sql](../../infra/database/migrations/0019_edu026_tutor_availability_scheduling.sql)

---

## 1. REST Endpoints

### Tutor Availability, Leave & Preferences (`/api/v1/tutors/me/*`)

- `GET /api/v1/tutors/me/availability` — Rules, exceptions, leave, and scheduling preferences
- `POST/PUT/DELETE /api/v1/tutors/me/availability/rules` — Recurring weekly availability rules & windows
- `GET /api/v1/tutors/me/availability/calendar` — Day/Week/Month calendar view
- `POST/PUT/DELETE /api/v1/tutors/me/availability/exceptions` — Extra availability & blocked periods
- `GET /api/v1/tutors/me/availability/slots` — DST-aware calculated slots in viewer timezone
- `GET/POST /api/v1/tutors/me/leave-requests`, `GET /leave-requests/:id`, `POST /leave-requests/:id/cancel`
- `GET/PUT /api/v1/tutors/me/scheduling-preferences` — Notice, booking window, buffer, daily limits & durations

### Admin Leave & Availability (`/api/v1/admin/tutors/*`)

- `GET /api/v1/admin/tutors/leave-requests`
- `POST /api/v1/admin/tutors/leave-requests/:id/approve`, `reject`
- `GET /api/v1/admin/tutors/:id/availability`

---

## 2. Timezone, Precedence & Security Controls

- **DST-Safe Local Schedule Evaluation:** Recurring local windows use `Intl.DateTimeFormat` offset resolution per date so local wall-clock hours remain invariant across DST transitions.
- **Strict Precedence:** `BLOCKED_TIME`, `HOLIDAY`, `PERSONAL_LEAVE`, and `APPROVED` leave requests override both recurring rules and `EXTRA_AVAILABILITY`.
- **Approval & Ownership Enforcement:** Unapproved tutors cannot create availability rules (`403`); tutors cannot approve/reject their own leave (`403`).
- **Pending Live Verification:** Applying `0019_edu026_tutor_availability_scheduling.sql` against live Supabase/PostgreSQL and staging UI sign-off remain pending.
