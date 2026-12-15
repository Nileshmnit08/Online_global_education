# EDU-AUTH-ADMIN-ACCESS-01 — Admin Access Report

Date: 2026-12-14. The live database was not accessed and no login was attempted on the live site.

## Where to log in

**https://online-global-education-web.vercel.app/admin/login** (page answered 200 on this date)

Sign in with the account's email or mobile number, and its password. There is no separate admin ID.

## Authentication

| Item | Finding |
|---|---|
| Provider | The platform's own NestJS API with JWT sessions. **Not Supabase Auth**: Supabase only hosts the database. Changing a password in the Supabase Auth screens has no effect. |
| Passwords | argon2id hashes in `users.password_hash`. They cannot be read back. |
| Roles | `roles` and `user_roles`. The admin portal accepts `SUPER_ADMIN` and `PLATFORM_ADMIN`; the API enforces this on each request. |
| Account states | Only `ACTIVE` accounts can sign in. |
| Public registration | Cannot create an administrator. |

## Existing admin account

**Not determined.** No administrator email is stored in the repository, and the live database was not queried. Run this read-only query in the Supabase SQL editor:

```sql
select u.email, u.mobile_number, u.account_status, r.code as role,
       ur.status as role_status, ur.expires_at, u.password_hash is not null as has_password
from user_roles ur
join users u on u.id = ur.user_id
join roles r on r.id = ur.role_id
where r.code in ('SUPER_ADMIN', 'PLATFORM_ADMIN') and u.deleted_at is null;
```

The `email` column is the admin login ID.

## Setting or resetting the password

Both commands run on your own computer, ask for the password without showing it, and print the database they are about to change. Press Ctrl+C if that is not the database you expect. The database is taken from `DATABASE_URL`, or from `services/api/.env`.

```powershell
cd d:\Online_Global_Tution\services\api
npm run build
```

| Query result | Command | Effect |
|---|---|---|
| No `SUPER_ADMIN` row | `npm run admin:bootstrap` | Creates one new Super Admin with the email and password you type. Use an email that has no account yet. |
| A `SUPER_ADMIN` row, password unknown | `npm run admin:reset-password` | Sets a new password on that account and signs it out everywhere. |

Passwords need 12 to 128 characters with an upper-case letter, a lower-case letter and a number.

Neither command promotes an existing account or reactivates a suspended one. The reset command works only for Super Admins.

### Without the database password

On 2026-12-14 the database password in `services/api/.env` was rejected (P1000). From `services/api`, `node scripts/admin-sql.js` (add `--reset` for an existing Super Admin) asks for the email and password and copies SQL to the clipboard, containing only the password hash. Run it in the Supabase SQL editor. It applies the same refusals as the commands above, and was tested on a throwaway database. No admin account had been created when this was written.

## Email password reset does not work

The only email provider in the code, live code included, is a mock. **Forgot password** reports success but sends nothing. A real email provider has to be added before it can be relied on. No reset token is written to logs.

## Added for this task

Not committed or deployed; it runs from the local copy.

- `services/api/src/cli/reset-admin-password.ts` and the `admin:reset-password` script.
- `ask` exported from `bootstrap-admin.ts`.
- `services/api/src/cli/tests/admin-access.db.spec.ts`.

## Verification (throwaway PostgreSQL, current local code)

| Check | Result |
|---|---|
| Provisioned Super Admin signs in | Pass |
| Admin API routes, including user management, open for Super Admin | Pass |
| Student refused (403), anonymous refused (401) | Pass |
| Registration as Super Admin refused | Pass |
| Reset command works, ends old sessions, old password refused | Pass |
| Reset refuses students, unknown emails and suspended accounts | Pass |
| Admin screens in a browser (`admin-accounts-seeded`) | 2 passed |
| Password reset by email | **Fail on live**: no email is delivered |
| Live login | Not tested; needs your credentials |

## Blockers

1. The live admin account is unknown until the query above is run.
2. No email delivery.
3. User and credential management (EDU-WEB-027) is in a local commit and not deployed.
