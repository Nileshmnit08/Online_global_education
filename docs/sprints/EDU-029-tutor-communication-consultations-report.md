# EDU-029 — Tutor Enquiries, Student-Tutor Communication & Pre-Booking Consultation Report

**Sprint:** EDU-029  
**Module:** `services/api/src/modules/tutors/communication/`  
**Migration:** [0022_edu029_tutor_communication_consultations.sql](../../infra/database/migrations/0022_edu029_tutor_communication_consultations.sql)

---

## 1. REST Endpoints (29 Endpoints)

- **Student (`/api/v1/students/me/tutor-enquiries*`):** `POST /`, `GET /`, `GET /:id`, `POST /:id/messages`, `GET /:id/messages`, `POST /:id/resolve`, `POST /:id/close`, `POST /:id/report`
- **Parent (`/api/v1/parents/me/*`):** `POST /children/:studentId/tutor-enquiries`, `GET /children/:studentId/tutor-enquiries`, `POST /tutor-enquiries/:id/messages`, `GET /tutor-enquiries/:id/messages`
- **Tutor (`/api/v1/tutors/me/enquiries*`):** `GET /`, `GET /:id`, `POST /:id/messages`, `POST /:id/accept`, `POST /:id/decline`, `POST /:id/resolve`, `POST /:id/close`
- **Consultations (`/api/v1/tutor-consultations*`):** `POST /`, `GET /:id`, `POST /:id/accept`, `POST /:id/decline`, `POST /:id/propose-time`, `POST /:id/cancel`
- **Admin Moderation (`/api/v1/admin/tutor-communication/*`):** `GET /reports`, `GET /reports/:id`, `POST /reports/:id/resolve`, `POST /conversations/:id/restrict`

---

## 2. Child Safety, Privacy & Pending Verification

- **Published Tutor & Guardian Checks:** Only `PUBLISHED` + `APPROVED` tutors can receive enquiries; parent enquiries require an `ACTIVE` guardian relationship.
- **Participant Isolation & Closed/Restricted Blocking:** Non-participants receive `403`; closed or moderated-restricted conversations block new messages (`403`).
- **Unscanned Attachment Protection:** Attachments with `scanStatus !== 'CLEAN'` never expose `storageReference` in message responses.
- **Non-Booking Consultations:** Accepted consultation requests explicitly return `bookingStatus: 'NOT_A_CONFIRMED_BOOKING'`.
- **Pending Live Verification:** Applying `0022_edu029_tutor_communication_consultations.sql` against live Supabase/PostgreSQL and staging UI sign-off remain pending.
