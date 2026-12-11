# EDU-019 — Student Profile, Onboarding & Learning Dashboard Report

**Sprint:** EDU-019  
**Module:** `services/api/src/modules/students/`  
**Migration:** [0013_edu019_student_onboarding_dashboard.sql](../../infra/database/migrations/0013_edu019_student_onboarding_dashboard.sql)

---

## 1. REST Endpoints (`/api/v1/students/me/*`)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/students/me/onboarding` | Bearer JWT | Get onboarding status & saved steps |
| `PUT` | `/api/v1/students/me/onboarding` | Bearer JWT | Save step progress or complete onboarding |
| `GET` | `/api/v1/students/me/profile` | Bearer JWT | Get unified student profile |
| `PUT` | `/api/v1/students/me/profile` | Bearer JWT | Update permitted student profile fields |
| `GET` | `/api/v1/students/me/profile-completion` | Bearer JWT | Get completion percentage & missing fields |
| `GET` | `/api/v1/students/me/dashboard` | Bearer JWT | Get context-scoped learning dashboard |
| `GET` | `/api/v1/students/me/academic-contexts` | Bearer JWT | List active enrolment contexts |
| `POST` | `/api/v1/students/me/active-context` | Bearer JWT | Switch active academic context |
| `GET` | `/api/v1/students/me/learning-preferences` | Bearer JWT | Get learning preferences |
| `PUT` | `/api/v1/students/me/learning-preferences` | Bearer JWT | Update learning preferences |

---

## 2. Verification & Honest Empty States

- **Self-Service Identity Isolation:** Student ID is always derived from `authUser.userId`; switching to another student's `enrolmentId` returns `403 Forbidden`.
- **No Fabricated Data:** `learningProgress` and `attendance` explicitly return `status: 'NOT_INTEGRATED'` and `percentage: null` until live-class and learning modules are integrated.
- **Pending Staging Verification:** Executing `0013_edu019_student_onboarding_dashboard.sql` against live Supabase/PostgreSQL and staging UI sign-off remain pending until database connectivity is configured.
