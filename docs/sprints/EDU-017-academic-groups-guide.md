# EDU-017 — Class, Batch, Cohort & Academic Group Management Guide

**Sprint:** EDU-017  
**Module:** `services/api/src/modules/academic/groups/`  
**Migration:** [0012_edu017_academic_groups.sql](../../infra/database/migrations/0012_edu017_academic_groups.sql)

---

## 1. Group Types & Business Rules

- **Group Types:** `CLASSROOM`, `BATCH`, `COHORT`, `STUDY_GROUP`, `ONE_TO_ONE` (capacity automatically enforced as `1` for `ONE_TO_ONE`).
- **Transactional Capacity & `FULL` Transition:** Prevents over-allocation and duplicate active memberships; automatically sets `status = 'FULL'` when capacity is reached.
- **Historical Transfers:** Transfers mark previous membership `TRANSFERRED` with `left_at` timestamp, create a new `ACTIVE` membership, and record `group_transfers`.
- **Access Isolation:** Students view only groups they belong to; tutors view only groups they are assigned to; users cannot self-assign as instructors.

---

## 2. REST Endpoints (14 APIs)

| Method | Endpoint | Auth / Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/academic/groups/me` | Bearer JWT | Get own student/instructor groups |
| `GET` | `/api/v1/academic/groups` | Bearer JWT | List groups (institution-scoped) |
| `GET` | `/api/v1/academic/groups/:id` | Member / Instructor / Admin | Group details |
| `GET` | `/api/v1/academic/groups/:id/students` | Member / Instructor / Admin | Group membership |
| `GET` | `/api/v1/academic/groups/:id/overview` | Member / Instructor / Admin | Group dashboard overview |
| `POST` | `/api/v1/admin/academic/groups` | `group.manage` | Create group |
| `PUT` | `/api/v1/admin/academic/groups/:id` | `group.manage` | Update group / capacity |
| `POST` | `/api/v1/admin/academic/groups/:id/activate` | `group.manage` | Activate group |
| `POST` | `/api/v1/admin/academic/groups/:id/students` | `group.manage` | Allocate students |
| `DELETE` | `/api/v1/admin/academic/groups/:id/students/:studentId` | `group.manage` | Remove student |
| `POST` | `/api/v1/admin/academic/groups/:id/transfers` | `group.manage` | Transfer student |
| `POST` | `/api/v1/admin/academic/groups/:id/instructors` | `group.manage` | Assign instructor |
| `DELETE` | `/api/v1/admin/academic/groups/:id/instructors/:instructorId` | `group.manage` | Remove instructor |
| `POST` | `/api/v1/admin/academic/groups/:id/subjects` | `group.manage` | Map subject/course to group |
