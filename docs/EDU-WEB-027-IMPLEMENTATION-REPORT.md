# EDU-WEB-027 — Implementation Report

Built on the existing custom JWT and database-session authentication. No second authentication system, no database migration, no new dependency. Nothing was committed, deployed or provisioned.

## API

New module `services/api/src/modules/account-admin/`, beside the existing `AdminUsersController`. All routes need the `user.manage` permission; a Super Admin holds it implicitly.

| Method and path (`/api/v1/admin/users`) | Purpose |
|---|---|
| `GET /` (extended) | Adds `group` (administrators, tutors, students, pending, deactivated), `limit` (max 100), `offset`, name search and last sign-in. |
| `PATCH /:id/status` (existing, tightened) | Activate, suspend, reactivate. |
| `POST /` | Create an account (status PENDING, no password) and send an invitation. Limited to 10 a minute. |
| `GET /:id` | Account detail: roles, status, last sign-in, session count, whether a password is set. |
| `PATCH /:id` | Name and phone; email only until the invitation is accepted. |
| `PUT /:id/role` | Change the platform role. |
| `POST /:id/invite` | Send a new invitation; the earlier link stops working. |
| `POST /:id/reset-password` | Email the account holder a reset link. |
| `POST /:id/revoke-sessions` | Sign the account out everywhere. |
| `GET /:id/audit-logs` | Administrative history of the account. |

The brief's suggested `activate` and `deactivate` routes were not added: `PATCH /:id/status` already does both.

## Changes to existing behaviour

- Revoked and expired role assignments no longer grant access (`identity.repository.ts`).
- Re-assigning a previously revoked role now works; it used to hit the unique index.
- Role assignment, revocation and status changes follow one rule (`authorization/account-access.ts`).
- Creating, editing and granting permissions to roles now needs SUPER_ADMIN.
- An account with no password cannot be set to ACTIVE.
- Deactivating an account also voids its unused reset and invitation links.
- `POST /identity/password/reset` also accepts an invitation: a PENDING account with no password becomes ACTIVE with a verified email.

## Web

The Users tab of `/admin/users` (`components/admin-users/accounts.tsx`) has the groups, search, role and status filters, paging, a create form, and a per-account view with profile, password and sign-in, role and access, and history. The other tabs of that page are unchanged. There is no password field anywhere in it. New accounts have no status choice: they are pending until the person sets a password.

## Super Admin provisioning (not run)

The existing command already meets the brief. It works only while no Super Admin exists.

```
cd services/api
npm run build
# DATABASE_URL must point at the intended database. The command prints host and database name first.
# Email and password come from BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD or a hidden prompt.
npm run admin:bootstrap
```

Whether the live database already has a Super Admin was not checked.

## Configuration

| Variable | Needed |
|---|---|
| `PASSWORD_RESET_BASE_URL` | Must be the live web address followed by `/reset-password`, or links point at localhost. |
| `INVITE_EXPIRY_SECONDS` | Optional; default 72 hours. |

## Not done

- **Email is not delivered.** Only the mock adapter exists, so an invited person cannot receive the link and an account created here cannot yet be used. The screen and API say so (`delivery: NOT_CONFIGURED`). A real adapter needs an email service and its credentials, which is an owner decision.
- Forcing a password change at next sign-in is not supported by the current authentication and was not added.
- No permission was granted to PLATFORM_ADMIN. A Super Admin can grant `user.manage` through `PUT /authorization/roles/:id/permissions`; there is no screen for that.
