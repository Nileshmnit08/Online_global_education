# EDU-010 — RBAC & Permission Management Guide

**Sprint:** EDU-010  
**Module:** `services/api/src/modules/authorization/`  
**Migration:** [0006_edu010_rbac_permissions.sql](../../infra/database/migrations/0006_edu010_rbac_permissions.sql)

---

## 1. Three-Level Authorisation Architecture

1. **Level 1 — Role-Based Permissions (`PermissionGuard` + `@RequirePermissions`):** Evaluates effective permissions from active, unexpired `user_roles` → `role_permissions` (with per-user cache & immediate invalidation on changes).
2. **Level 2 — Resource-Based Policies (`PolicyGuard` + `@RequirePolicy`):** Enforces ownership and relationship boundaries (`SELF_OR_ADMIN`, `PARENT_LINKED_CHILD`, `TUTOR_ASSIGNED_STUDENT`).
3. **Level 3 — Context-Based Restrictions:** Validates `institutionId`, `organisationId`, and `x-active-role` context switching against assigned roles.

---

## 2. REST Endpoints (`/api/v1/authorization/*`)

| Method | Endpoint | Permission Required | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/authorization/roles` | `role.manage` | List roles with user counts & permissions |
| `POST` | `/api/v1/authorization/roles` | `role.manage` | Create custom role |
| `GET` | `/api/v1/authorization/roles/:id` | `role.manage` | Get role details |
| `PUT` | `/api/v1/authorization/roles/:id` | `role.manage` | Update role (protects `SUPER_ADMIN`) |
| `DELETE` | `/api/v1/authorization/roles/:id` | `role.manage` | Deactivate custom role (blocks system roles) |
| `GET` | `/api/v1/authorization/permissions` | `role.manage` | List full permission catalogue |
| `PUT` | `/api/v1/authorization/roles/:id/permissions` | `role.manage` | Assign permissions & invalidate caches |
| `GET` | `/api/v1/authorization/users/:id/roles` | `user.manage` | List user's role assignments |
| `POST` | `/api/v1/authorization/users/:id/roles` | `user.manage` | Assign scoped role (with optional expiry) |
| `DELETE` | `/api/v1/authorization/users/:id/roles/:roleId` | `user.manage` | Revoke role assignment |
| `GET` | `/api/v1/authorization/me` | Authenticated | Return active context, roles & effective permissions |
| `GET` | `/api/v1/authorization/audit-logs` | `audit.view` | View immutable `authorization_audit_logs` |
