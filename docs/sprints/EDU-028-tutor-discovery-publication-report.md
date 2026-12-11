# EDU-028 — Tutor Profile Publishing, Public Tutor Listing & Discovery Foundation Report

**Sprint:** EDU-028  
**Module:** `services/api/src/modules/tutors/discovery/`  
**Migration:** [0021_edu028_tutor_discovery_publication.sql](../../infra/database/migrations/0021_edu028_tutor_discovery_publication.sql)

---

## 1. REST Endpoints

### Public & Student Discovery (`/api/v1/discovery/tutors*`, `/api/v1/students/me/favourite-tutors*`)

- `GET /api/v1/discovery/tutors`, `GET /api/v1/discovery/tutors/search`, `GET /api/v1/discovery/tutors/filters`
- `GET /api/v1/discovery/tutors/:slug`, `GET /:id/services`, `GET /:id/availability`
- `GET/POST/DELETE /api/v1/students/me/favourite-tutors`

### Tutor Public Profile (`/api/v1/tutors/me/public-profile*`)

- `GET/PUT /api/v1/tutors/me/public-profile`
- `POST /submit`, `POST /publish`, `POST /unpublish`, `GET /status`

### Admin Publication Review (`/api/v1/admin/tutor-publications*`)

- `GET /api/v1/admin/tutor-publications`, `GET /:id`
- `POST /approve`, `POST /reject`, `POST /suspend`

---

## 2. Privacy, Ranking & Pending Verification

- **Public/Private Field Separation:** Public responses never expose `tutor_documents`, `userId`, email/mobile, or reviewer notes; visibility flags (`showCity`, `showQualifications`, `showExperience`) are enforced server-side.
- **Currency-Aware Price Filtering:** Price filters require `currencyCode` so incompatible currencies are never compared.
- **Honest Reviews Placeholder:** Public profile returns `reviews: { status: 'NOT_INTEGRATED', items: [] }` without fabricated ratings.
- **Pending Live Verification:** Applying `0021_edu028_tutor_discovery_publication.sql` against live Supabase/PostgreSQL and staging UI sign-off remain pending.
