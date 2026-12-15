# EDU-WEB-037 — Implementation

All changes are local. Nothing was committed, pushed, deployed or applied to production.

## What changed

**Speed and reliability**
- Header badge uses `/students/me/notifications/unread-count`; the inbox is read only on the notifications pages, and updates the badge itself.
- The count route looks for new events at most once a minute per person per instance. The inbox still looks every time. So the badge can lag by up to a minute.
- Profile bundle reads, and language, category and preference writes, are grouped into transactions.
- One `/users/me/profile` request is shared; the profile page no longer asks for analytics.
- Requests are cancelled when no longer needed; a time-out is not retried.
- Database pool and connection errors now answer 503 `DATABASE_UNAVAILABLE`, logged with the Prisma code.

**Forms and data**
- Migration `0035`: qualification and experience foreign keys (RC4).
- Teaching experience: new add / edit / remove editor; `DELETE /tutors/me/experience/:id`; start date editable; end date cleared for a current role; date order checked.
- Change password: `POST /identity/password/change` and a form on the security page, using the existing password policy and hashing.
- "Discard changes" on personal, professional, language and preference forms.
- Countries requested with `limit=100` (tutor and student profile forms). Production's catalogue holds only India (checked with a public read), so the forms show a dropdown only when there are at least two countries, and keep the 2-letter code box otherwise.
- Time zones validated; cleared professional fields stored as empty.
- `/tutors/me/*` profile routes require `TUTOR` or `TEACHER`.
- Corrected the e-mail wording.

## Files modified for this sprint

The working tree also holds uncommitted work from earlier sprints, some in the same files (notably `notification-sync.service.ts`). Stage with care.

API (`services/api/src`):
- `common/filters/global-exception.filter.ts`, `global-exception.filter.spec.ts` (new)
- `modules/tutors/`: `tutors.controller.ts`, `tutors.service.ts`, `tutors.repository.ts`, `interfaces/tutors.interfaces.ts`, `dto/tutors.dto.ts`, `tests/in-memory-tutors.repository.ts`, `tests/tutor-account.db.spec.ts` (new)
- `modules/users/dto/users.dto.ts`
- `modules/notifications/`: `notifications.controller.ts`, `notification-sync.service.ts`, `notifications.repository.ts`
- `modules/identity/password-recovery/`: `password-recovery.controller.ts`, `.service.ts`, `.repository.ts`, `interfaces/password-recovery.interfaces.ts`, `dto/password-recovery.dto.ts`, `tests/in-memory-password-recovery.repository.ts`

Web (`apps/web`):
- `src/lib/`: `api.ts`, `session.tsx`, `tutor.ts`, `tutorAccount.ts`
- `src/hooks/`: `tutor.ts`, `account.ts`, `tutorAccount.ts`
- `src/app/providers.tsx`
- `src/components/`: `query.tsx`, `portal-shell.tsx`, `account/notifications.tsx`, `tutor/profile.tsx`, `tutor/account/settings.tsx`, `tutor/account/edit.tsx`
- `e2e/tutor-account.spec.ts`, `e2e/tutor-account-seeded.spec.ts`

Other: `infra/database/migrations/0035_tutor_profile_history_keys.sql` (new), `docs/EDU-WEB-037-*.md`, `docs/frontend/screenshots/edu-web-037-*`.

The session, query, header and API client changes affect all portals, not only the tutor portal.

## Measured effect (local reproduction, 150 ms round trip, one connection)

| | Before | After |
|---|---|---|
| Profile page requests | 7 | 5 |
| Profile page, last request finished | 47 s, 2 failed | 34 s, 0 failed |
| Three tabs at once, failures | 16 of 21 | 11 of 15 |
| `GET /tutors/me/profile` | 8.2 s | 6.7 s |
| `PUT /tutors/me/profile` | 9.8 s | 7.4 s |
| `PUT /tutors/me/languages` | 6.3 s | 4.7 s |
| Badge (`unread-count`) | 7.3 s (full inbox) | 3.1 s |

**The code changes help but do not make the pages fast or dependable.** That needs the configuration changes below.

| Same code, with | Profile page | Three tabs, failures |
|---|---|---|
| current configuration | 34 s | 11 of 15 |
| `connection_limit=5` | 6.8 s | 0 |
| database near the API | 3.3 s | 0 |
| both | 0.5 s | 0 |

These are simulations on one machine. Real numbers will differ.

## Proposals awaiting approval (nothing applied)

**1. Apply migration `0035` to production.** Check first; both counts must be 0, otherwise the migration stops without changing anything:

```sql
select count(*) from tutor_qualifications q where not exists (select 1 from tutor_profiles p where p.id = q.tutor_id);
select count(*) from tutor_experience e where not exists (select 1 from tutor_profiles p where p.id = e.tutor_id);
```

Until it is applied, adding qualifications and experience keeps failing in production. It can be applied before or after the code is deployed.

**2. Move the API functions next to the database.** Set the API project's Vercel function region to `hnd1` (Tokyo). Confirm the production database region in Supabase first; it was read from the local `.env`. Needs a redeploy.

**3. Raise the connection limit.** In the API project's production `DATABASE_URL`, change `connection_limit=1` to `connection_limit=5`, keeping `pgbouncer=true`. Watch the Supabase pooler's client count afterwards. Needs a redeploy.

## Remaining limitations

- Signed-in behaviour in production is unverified.
- The country dropdown appears only after more countries are added to the academic catalogue (a data change for an administrator).
- Subjects and expertise cannot be edited from the portal; profile photos are not supported.
- E-mail and push are not available; a forgotten password cannot be reset by message.
- No list of signed-in devices.
- The tutor's time zone on the profile and in account preferences are two separate settings.
- When a request is cancelled, the local web proxy logs `ECONNRESET`. It is harmless.
