# EDU-WEB-027 — Audit Report

Super Admin provisioning and backend user credential management. Audit done before any code change, by reading the repository. The live database and live configuration were not accessed.

## 1. Authentication architecture (keep it)

| Area | What exists |
|---|---|
| Provider | Custom JWT access and refresh tokens with database sessions, in `services/api`. Supabase is used only as PostgreSQL; no Supabase Auth SDK is used. |
| Password hashing | argon2id (memory 65536, time 3, parallelism 1). `password_hash` is never returned by any endpoint reviewed. |
| Sessions | `user_sessions`; refresh token stored as SHA-256, rotated, reuse revokes all sessions. |
| Per-request check | Session not revoked or expired, user `ACTIVE`, `securityVersion` matches. Roles are read from the database, not from the token or the client. |
| Self-registration | STUDENT, PARENT, TUTOR only. |
| Reset | `password_reset_requests`: hashed, single-use, expiring (15 min default); consuming it revokes all sessions. |
| Login history | `authentication_events` (`LOGIN_SUCCEEDED`), so last login needs no new column. |
| Admin audit | `authorization_audit_logs`. |
| Account states | PENDING, ACTIVE, SUSPENDED, LOCKED, CLOSURE_REQUESTED, CLOSED. |
| Roles | SUPER_ADMIN, PLATFORM_ADMIN, STUDENT, PARENT, TUTOR and others. No migration grants any permission to any role, so unless rows were added by hand only SUPER_ADMIN holds `user.manage`. |

## 2. Super Admin provisioning: already exists

`services/api/src/cli/bootstrap-admin.ts` (`npm run admin:bootstrap`) is a command-line tool, not an endpoint. It takes credentials from environment variables or a hidden prompt, holds an advisory lock, refuses if any SUPER_ADMIN or the email already exists, hashes with argon2id, records an audit event and verifies the result. This meets section 3 of the brief. It was not run against any real database.

## 3. Existing user administration

- API: `GET /admin/users` (email or phone search, role, status; fixed limit of 50, no paging) and `PATCH /admin/users/:id/status`.
- API: role assignment at `/authorization/users/:id/roles`, role editing at `/authorization/roles`.
- Web: the "Users" tab of `/admin/users` lists accounts and changes status. The same page holds the tutor services, verification and leave tabs.
- Missing: create account, invitation, admin-initiated reset, profile edit, role change in the UI, paging, per-user history.

## 4. Security findings in existing code

| # | Severity | Finding |
|---|---|---|
| F1 | High | `revokeUserRole` only stops a Super Admin removing their own role. Any holder of `user.manage` can remove SUPER_ADMIN from another account. |
| F2 | High | Any holder of `user.manage` can grant PLATFORM_ADMIN (or any role except SUPER_ADMIN) to another account. The brief reserves administrator roles to Super Admins. |
| F3 | High | Any holder of `role.manage` can add permissions such as `user.manage` to a role they hold. |
| F4 | Medium | Account status protects only SUPER_ADMIN targets; an administrator with `user.manage` can suspend other administrators. |
| F5 | High, deployment dependent | `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` fall back to fixed development strings if unset, with no production refusal. Whether the live deployment sets them was not checked. |
| F6 | Functional | The only email adapter is `MockEmailAdapter`. No password reset, verification or invitation email is delivered anywhere. |
| F7 | Functional | Self-service reset requires a verified email. With F6, ordinary accounts cannot verify, so "Forgot password" cannot work for them. |

F1–F4 are reachable only by an account that already holds the named permission. With no permissions seeded, that is normally SUPER_ADMIN alone, unless permissions were added to the live database.

## 5. Plan

1. Reuse the existing tables, hashing, reset tokens and audit log. No second authentication system, no database migration.
2. One rule for who may act on whom: a Super Admin may manage anyone; anyone else holding `user.manage` may manage only accounts whose roles are all STUDENT, PARENT, TUTOR or TEACHER. Apply it to status, roles, profile, invitation and reset (F1, F2, F4).
3. Restrict role and permission editing to Super Admins (F3).
4. Extend `/admin/users`: paging and group filters, detail with last login, create with invitation, resend, reset, profile edit, role change, session revocation, per-user history.
5. Invitations use the existing single-use token table with a longer expiry, accepted through the existing reset-password page.
6. State plainly in the API and UI when email is not delivered (F6). Choosing an email service is a decision for the owner.
7. F5 is reported, not changed here: making startup fail could take the live API down if the variables are missing. It should be checked before anything else.
