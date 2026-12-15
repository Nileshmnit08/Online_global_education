# EDU-ASSIGN-002 — Test environment

- Database: throwaway PostgreSQL 17 from the `embedded-postgres` npm package (17.12.0-beta.19), data directory in a session scratchpad,
  non-persistent, bound to `127.0.0.1:54329`, database `assign002`, UTF8 / C locale. No credentials are recorded in this repository.
- Isolation: the spec refuses to run unless `TEST_DATABASE_URL` host is `localhost` or `127.0.0.1`, and sets `DATABASE_URL` itself before importing the app.
  No Supabase or production connection was used. The server was stopped (by its own process id) when testing ended.
- Schema: all 35 files in `infra/database/migrations` applied in order to the empty database → 261 public tables. No schema change was made.
- Test data: synthetic users/courses created through the real APIs (register, tutor onboarding, admin approve, admin course create, enrolment),
  names prefixed with a per-run id. Two direct DB writes, as in the existing specs: promote the admin role, set student display names.
- Cleanup: the database is discarded; nothing outside it was touched.
- Rate limiting is replaced by a pass-through throttler store in the spec (same as the existing DB specs).
- Frontend: Playwright ran against `npm run build` + `npm run start` (port 3001), Microsoft Edge.
