# EDU-LIVE-001 — API Matrix

Reused existing endpoints without adding duplicate APIs or database migrations:

| Endpoint | Controller | Role | Used By |
|---|---|---|---|
| `GET /api/v1/tutors/me/classes/summary` | `TutorClassesController` | `TUTOR`, `TEACHER` | Tutor KPI cards |
| `GET /api/v1/tutors/me/classes` | `TutorClassesController` | `TUTOR`, `TEACHER` | Tutor Live Classes list & filters |
| `GET /api/v1/tutors/me/classes/:id` | `TutorClassesController` | `TUTOR`, `TEACHER` | Tutor class details & classroom link |
| `POST /api/v1/tutors/me/classes/:id/complete` | `TutorClassesController` | `TUTOR`, `TEACHER` | End / complete class |
| `PUT /api/v1/tutors/me/classes/:id/meeting-link` | `TutorClassesController` | `TUTOR`, `TEACHER` | Save classroom meeting URL |
| `POST /api/v1/tutors/me/classes/:id/reschedule` & `cancel` | `TutorClassesController` | `TUTOR`, `TEACHER` | Reschedule / cancel class |
| `GET /api/v1/students/me/classes/summary` | `StudentClassesController` | `STUDENT` | Student KPI cards |
| `GET /api/v1/students/me/classes` | `StudentClassesController` | `STUDENT` | Student Live Classes & waiting state |
| `GET /api/v1/students/me/classes/:id` | `StudentClassesController` | `STUDENT` | Student class details & join link |
