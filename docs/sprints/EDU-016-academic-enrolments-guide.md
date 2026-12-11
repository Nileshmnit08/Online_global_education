# EDU-016 — Academic Enrolment, Student-Class Mapping & Course Registration Guide

**Sprint:** EDU-016  
**Module:** `services/api/src/modules/enrolments/`  
**Migration:** [0011_edu016_academic_enrolments.sql](../../infra/database/migrations/0011_edu016_academic_enrolments.sql)

---

## 1. Key Capabilities

- **Dual Enrolment Support:** Institution-managed (`PENDING → ACTIVE`), Direct-to-Student (`ACTIVE`), and Professional/Independent Course enrolments—allowing one student to hold multiple simultaneous enrolments.
- **Classroom Separation:** Introduces `academic_classes` and `student_class_assignments` separately from `grades` master records, with transactional `academic_transfers`.
- **Academic Validation Engine:** Enforces active student account, non-completed academic year, pathway-level compatibility, subject-level mapping, published course status, prerequisite checks, and duplicate enrolment prevention.
- **Access Isolation:** Students view only their own enrolments; verified parents view linked children (read-only); institution admins are scoped by `institution_id`.

---

## 2. REST Endpoints (12 APIs)

| Method | Endpoint | Auth / Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/enrolments` | Bearer JWT | Create student enrolment request |
| `GET` | `/api/v1/enrolments/me` | Bearer JWT | Get own academic enrolments |
| `GET` | `/api/v1/enrolments/me/courses` | Bearer JWT | List own registered courses |
| `GET` | `/api/v1/enrolments/:id` | Self / Verified Parent / Admin | Get enrolment details |
| `POST` | `/api/v1/enrolments/:id/subjects` | Self / Admin | Select mandatory & elective subjects |
| `POST` | `/api/v1/enrolments/courses` | Bearer JWT | Register directly for a published course |
| `GET` | `/api/v1/academic/available-subjects` | Public | List eligible subjects for level/curriculum |
| `POST` | `/api/v1/admin/enrolments` | `enrolment.manage` | Create administrative enrolment |
| `PUT` | `/api/v1/admin/enrolments/:id/approve` | `enrolment.approve` | Approve pending enrolment |
| `PUT` | `/api/v1/admin/enrolments/:id/reject` | `enrolment.approve` | Reject pending enrolment |
| `POST` | `/api/v1/admin/enrolments/:id/transfer` | `enrolment.manage` | Transfer student between classes |
| `GET` | `/api/v1/admin/enrolments` | `enrolment.manage` | Search enrolments (institution-scoped) |
