# @edu/web

Next.js app for the public pages and the Student, Tutor, Parent and Admin portals.

## Run locally

Use two terminals, from the repository root.

```powershell
# 1. API (reads services/api/.env) on http://localhost:3000
cd services/api; npm run start:dev

# 2. Web on http://localhost:3001
cd apps/web; npm install; npm run dev
```

Browser calls go to `/api/v1/*` on the web server, which forwards them to `API_URL`
(default `http://localhost:3000`, see `.env.example`). No database credential or
service key belongs in this app.

Keep port 3001: the API's CORS list and its email links use it.

## Accounts

Students, tutors and parents register at `/register`. There is no public or automatic
way to create an administrator: assign `SUPER_ADMIN` or `PLATFORM_ADMIN` in the database.
Accounts that have signed in cannot be deleted, so avoid throwaway accounts on a shared database.

## Checks

```powershell
npm run typecheck
npm test                # unit tests: validation, role access, API client
npm run build
npm run test:e2e        # browser tests with a mocked API (needs the build; uses installed Edge)
```

`e2e/real-api.spec.ts` runs against a real API and is skipped by default. It creates
accounts, so use it only with a disposable database: set `E2E_REAL_API=1` and
`E2E_PASSWORD`, with `student@`, `tutor@`, `parent@` and `admin@example.test` already present.

## Layout

- `src/app`: routes. `(public)` holds public and sign-in pages; each portal folder has `dashboard` and `[section]`.
- `src/lib`: API client, session, role access, form schemas, sidebar entries.
- `src/components`: shared UI and the portal shell. Feature screens are imported from
  `apps/public-web` (`@public/*`) and `apps/admin-web` (`@admin/*`).

The current frontend CI workflow filters `apps/*-web`, so it does not check this app.
