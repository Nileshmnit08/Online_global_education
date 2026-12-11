# EDU-030 — Tutor Reviews, Ratings, Reputation & Quality Management & Phase 5 Summary Report

**Sprint:** EDU-030 (Final Sprint of Phase 5 — Tutor Management)  
**Module:** `services/api/src/modules/tutors/reviews/`  
**Migration:** [0023_edu030_tutor_reviews_reputation.sql](../../infra/database/migrations/0023_edu030_tutor_reviews_reputation.sql)

---

## 1. REST Endpoints (24 Endpoints)

- **Student (`/api/v1/students/me/*`):** `GET /review-eligibility`, `POST /tutor-reviews`, `GET /tutor-reviews`, `PUT /tutor-reviews/:id`, `POST /tutor-reviews/:id/report`
- **Parent (`/api/v1/parents/me/children/:studentId/*`):** `GET /review-eligibility`, `POST /tutor-reviews`
- **Tutor (`/api/v1/tutors/me/*`):** `GET /reviews`, `GET /reputation`, `POST /reviews/:id/response`, `PUT /reviews/:id/response`, `POST /reviews/:id/dispute`
- **Public Discovery (`/api/v1/discovery/tutors/:id/*`):** `GET /reviews`, `GET /rating-summary`
- **Admin Moderation & Quality (`/api/v1/admin/*`):** `GET /tutor-reviews`, `GET /tutor-reviews/:id`, `POST /tutor-reviews/:id/publish`, `reject`, `hide`, `GET /tutor-review-reports`, `POST /tutor-review-reports/:id/resolve`, `GET /tutor-review-disputes`, `POST /tutor-review-disputes/:id/resolve`, `GET /tutors/:id/quality-summary`

---

## 2. Rating Integrity & Phase 5 Gate Status

- **Verified Session Entitlements:** Reviews require an unconsumed, non-expired `tutor_review_entitlements` record; tutors cannot review themselves (`403`).
- **Reputation Calculation (`TutorReputationService`):** Includes only `PUBLISHED` reviews, excluding `DRAFT`, `PENDING_MODERATION`, `REJECTED`, `HIDDEN`, and `REMOVED`; recalculates immediately upon moderation or upheld disputes.
- **Public Privacy:** `studentId` and `submittedByUserId` are never exposed in public review endpoints.
- **Pending Live Verification:** Applying `0023_edu030_tutor_reviews_reputation.sql` (and prior Phase 5 migrations `0018`–`0022`) against live Supabase/PostgreSQL and staging UI/Product Owner sign-off remain pending.
