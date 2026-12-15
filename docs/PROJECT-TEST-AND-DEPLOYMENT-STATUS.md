# Online Global Education — Test & Deployment Status

## 1. Local Verification Results (Executed `2026-12-15` at `62e5446`)

| Application | Command | Result | Details |
|---|---|---|---|
| **Backend (`services/api`)** | `npx.cmd tsc --noEmit` | **PASS** | Exit `0` |
| **Backend (`services/api`)** | `npx.cmd nest build` | **PASS** | Exit `0` (`prisma generate` skipped due to local Windows DLL lock `EPERM` on `query_engine-windows.dll.node`) |
| **Backend (`services/api`)** | `npm.cmd test` (`jest`) | **PASS** | **71 passed, 19 skipped (90 suites)**; **225 passed, 146 skipped, 0 failed (371 tests)** in `56.428 s`. Skipped suites are `*.db.spec.ts` / `edu037` gated on a live test DB env var. |
| **Frontend (`apps/web`)** | `npm.cmd run typecheck` | **PASS** | Exit `0` |
| **Frontend (`apps/web`)** | `npm.cmd test` (`vitest run`) | **PASS** | **28 passed, 1 skipped (29 files)**; **345 passed, 2 skipped (347 tests)** in `4.37 s` (`apiUrl.live.test.ts` skipped). |
| **Frontend (`apps/web`)** | `npm.cmd run build` (`next build`) | **PASS** | Next.js `16.5.1` Turbopack (`externalDir: true`), **79/79 static pages** + dynamic routes built cleanly. |

*Note:* Playwright E2E suites in `apps/web/e2e/` (`35+` specs including mocked and `*-seeded.spec.ts` / `real-api.spec.ts`) were **not** executed during this read-only audit; `ms-playwright` headless browser binary is not installed locally (`channel: 'chrome'` works).

---

## 2. CI/CD Workflows (`.github/workflows/`)

- **`ci-backend.yml`:** Node `22`, Postgres `16-alpine` + Redis `7-alpine` services, runs `0001` & `0002` + `0001_schema_validation.sql`, `npm ci`, `tsc --noEmit -p tsconfig.build.json`, `npm test`, `npm run build`, `npm audit` (`continue-on-error: true`).
- **`ci-frontend.yml`:** Node `22`, `npm ci` in `apps/web`, `npm run typecheck`, `npm test`, `npm run build`.
- **`deploy.yml`:** Placeholder echo steps for AWS ECS Fargate / RDS (legacy blueprint; actual hosting is Vercel + Supabase).

---

## 3. Environments & Deployment Architecture

| Component | Target | Key Configuration & Notes |
|---|---|---|
| **Frontend** | Vercel `online-global-education-web` (`prj_0kSrydWpdCTshViskqjDmQ2xM0Ue`) | Root `apps/web`, Next.js 16. Requires `API_URL` set at **build time** to the live API URL. |
| **Backend** | Vercel `online-global-education-api` (`prj_9gubQMdPfPGQkD5VTcyZBYXioIur`) | Root `services/api`, NestJS preset, **Node `22.x`**. Requires Install Command `npm ci --include=dev` when `NODE_ENV=production` is set, and Build Command `npm run build`. |
| **Database** | Supabase PostgreSQL (`jrbuinhzbfobmxaeahlm`) | `DATABASE_URL` must use Transaction Pooler `:6543` with `?pgbouncer=true&connection_limit=1` to avoid Prisma prepared statement errors (`42P05` / `26000`). Migrations `0030`–`0034` must be verified against Supabase before deploying `62e5446`. |
| **Required API Env Names** | Vercel Dashboard (no values exposed) | `NODE_ENV`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGINS`, `COOKIE_SECURE`, `NOTIFICATION_JOB_SECRET` (+ optional email/SMS/OTP/storage vars in `services/api/.env.example`). |
