# EDU-011 — Unified User Profile & Account Management Guide

**Sprint:** EDU-011  
**Module:** `services/api/src/modules/users/`  
**Migration:** [0007_edu011_user_profiles.sql](../../infra/database/migrations/0007_edu011_user_profiles.sql)

---

## 1. REST Endpoints (`/api/v1/users/*` & `/api/v1/admin/users/*`)

| Method | Endpoint | Auth / Policy | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/users/me/profile` | Bearer JWT | Get own common profile & verification status |
| `PUT` | `/api/v1/users/me/profile` | Bearer JWT | Update own permitted profile fields |
| `GET` | `/api/v1/users/me/preferences` | Bearer JWT | Get language, timezone, date format & notification prefs |
| `PUT` | `/api/v1/users/me/preferences` | Bearer JWT | Update preferences |
| `POST` | `/api/v1/users/me/profile-photo` | Bearer JWT | Upload profile photo (JPEG/PNG/WebP magic-byte validated) |
| `DELETE` | `/api/v1/users/me/profile-photo` | Bearer JWT | Remove profile photo |
| `GET` | `/api/v1/users/me/roles` | Bearer JWT | Get role-specific profiles (`student`, `parent`, `tutor`, `teacher`, `admin`) |
| `GET` | `/api/v1/users/me/completion` | Bearer JWT | Calculate configurable profile completion percentage |
| `GET` | `/api/v1/users/:id/profile` | `SELF_OR_ADMIN` | View authorised user profile |
| `PATCH` | `/api/v1/admin/users/:id/status` | `user.manage` | Update account lifecycle status & revoke sessions if restricted |
| `GET` | `/api/v1/admin/users` | `user.manage` | Search & filter users by query, role, and status |
