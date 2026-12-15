# EDU-COURSE-003 — Database setup

- Engine: throwaway PostgreSQL 17 from the `embedded-postgres` npm package (17.12.0-beta.19), session scratchpad data directory, non-persistent, UTF8 / C locale (the Windows default WIN1252 rejects migration 0008), `127.0.0.1:54329`, database `course003`.
- Schema: all 35 files in `infra/database/migrations` applied in order to an empty database: 261 public tables. Prisma client generated from the unchanged `schema.prisma`. **No schema change, no migration written.**
- Isolation: DB specs throw unless the host is localhost/127.0.0.1 and set `DATABASE_URL` themselves. For the browser run the API was started from a neutral working directory (so `services/api/.env`, which holds the deployed credentials, was never loaded) with `DATABASE_URL` set explicitly to the throwaway database.
- Data: synthetic only, created through the real APIs (register, onboarding, admin approval, expertise, admin subject/level creation). Direct writes, as in earlier specs: promote the admin role; set nothing else. Cleanup = the database was discarded; it was rebuilt fresh before the final full run.
- Throttling: the Jest specs replace the throttler store; the browser run used the real one (it did trip the login limit once, see E2E results).
- Servers started by me (API, PostgreSQL, Next) were stopped by process id/port at the end.
- Production: untouched. No production credentials used or printed.
