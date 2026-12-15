# EDU-WEB-027 — Security Report

## Fixed

| # | Severity | Problem found in existing code | Fix |
|---|---|---|---|
| F0 | High | Revoking a role did not remove access: sign-in and every role check read all assignment rows, including revoked and expired ones. A revoked Super Admin stayed one. | Only active, unexpired rows count. |
| F1 | High | A holder of `user.manage` could remove SUPER_ADMIN from another account. | Only a Super Admin may act on an administrator. |
| F2 | High | A holder of `user.manage` could grant administrator roles. | Same rule. |
| F3 | High | A holder of `role.manage` could add permissions to their own role. | Role editing needs SUPER_ADMIN. |
| F4 | Medium | An administrator with `user.manage` could suspend other administrators. | Same rule. |

F0 to F4 exist in the currently deployed code.

**Before deploying F0:** anyone whose role row is revoked or expired in the live database has access today and will lose it. Check for such rows first (`user_roles` where `status <> 'ACTIVE'` or `expires_at < now()`), especially for your own administrator account.

## Open

| # | Severity | Item |
|---|---|---|
| F5 | High if unset | `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` fall back to fixed strings that are readable in the source. Anyone could then forge tokens. Check that both are set in the live API's settings. Recommended next step: refuse to start in production without them. |
| F6 | Functional | No email is delivered, so invitations, resets and verification cannot reach anyone. |
| R1 | Low | An administrator-initiated reset goes to the account's email even if it was never verified. A mistyped address at registration would receive it. The action is audited. |
| R2 | Low | Permission (not role) removal is cached for up to 60 seconds in each API instance. |
| R3 | Low | Rate limits are held in memory, per instance. |
| R4 | Cosmetic | Some oversight lists and counts still include people whose role was revoked. They grant no access. |

## The brief's security tests

All run against the whole application on a throwaway PostgreSQL (`account-admin.db.spec.ts`).

| Requirement | Evidence |
|---|---|
| Public cannot create an Admin or Super Admin | Registration refuses both roles; the admin route returns 401. |
| Students and tutors cannot reach admin APIs | 403 on every route. |
| Admin cannot promote themselves | 403 by both role routes. |
| Only a Super Admin manages admin roles | 403 for a platform administrator, including permission editing. |
| Passwords and hashes are never visible | No field sets or returns one; responses contain no hash. |
| Reset and invitation links are single-use | Second use returns 400. |
| Deactivated accounts cannot authenticate | Live session 401, sign-in 403, old link 400. |
| Changing IDs does not bypass | Protected targets return 403 by ID; unknown IDs 404. |
| Super Admin protection | Cannot be changed by others below that rank, nor by themselves for role and status. |
| Secrets do not reach the frontend | The link is sent only by email and is absent from responses and audit rows. No service-role key exists in this design. |
| Admin actions are logged | Actor, target, action, time; no tokens. No route edits or deletes the log. |

Account history shows administrative changes. Sign-ins and password changes are recorded separately in `authentication_events` and `password_security_events`.
