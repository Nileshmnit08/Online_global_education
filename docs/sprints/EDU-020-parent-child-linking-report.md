# EDU-020 — Parent-Child Linking, Guardian Consent & Family Account Management Report

**Sprint:** EDU-020  
**Module:** `services/api/src/modules/parents/`  
**Migration:** [0014_edu020_parent_child_linking.sql](../../infra/database/migrations/0014_edu020_parent_child_linking.sql)

---

## 1. REST Endpoints (`/api/v1/parents/*`)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/parents/me/profile` | Bearer JWT | Get authenticated parent profile |
| `PUT` | `/api/v1/parents/me/profile` | Bearer JWT | Update parent profile & preferences |
| `GET` | `/api/v1/parents/me/children` | Bearer JWT | List linked children & active permissions |
| `POST` | `/api/v1/parents/me/invitations` | Bearer JWT | Create parent-to-student or student-to-parent invitation |
| `GET` | `/api/v1/parents/me/invitations` | Bearer JWT | List invitations involving the user |
| `POST` | `/api/v1/parents/invitations/accept` | Bearer JWT | Accept single-use expiring invitation token |
| `POST` | `/api/v1/parents/relationships/:id/verify` | Bearer JWT | Verify relationship & record consent |
| `GET` | `/api/v1/parents/me/children/:id/dashboard` | Bearer JWT | Permission-scoped child dashboard |
| `GET` | `/api/v1/parents/me/children/:id/permissions` | Bearer JWT | View guardian access permissions |
| `PUT` | `/api/v1/parents/me/children/:id/permissions` | Bearer JWT | Update guardian access permissions (anti-escalation enforced) |
| `GET` | `/api/v1/parents/me/children/:id/consents` | Bearer JWT | View versioned consent records |
| `POST` | `/api/v1/parents/me/children/:id/consents` | Bearer JWT | Record or withdraw consent |
| `POST` | `/api/v1/parents/me/children/:id/revoke` | Bearer JWT | Immediately revoke guardian relationship |

---

## 2. Security, Privacy & Honest Empty States

- **No Student Account Enumeration:** `POST /api/v1/parents/me/invitations` returns a generic confirmation message when a target email/mobile does not resolve to an eligible student account.
- **Explicit Verification & Consent:** Relationships remain `INVITED` / `PENDING_VERIFICATION` until verified and consented (`ACTIVE`).
- **Least Privilege & Financial Separation:** `VIEW_FEES` is never auto-granted or inferred from academic permissions; guardians cannot escalate their own permissions (`403 Forbidden`).
- **Immediate Revocation & Consent Withdrawal:** Withdrawing consent or revoking a relationship immediately revokes `guardian_access_permissions` and blocks `/dashboard` access (`403 Forbidden`).
- **Pending Staging Verification:** Applying `0014_edu020_parent_child_linking.sql` against live Supabase/PostgreSQL and staging UI sign-off remain pending until database connectivity is configured.
