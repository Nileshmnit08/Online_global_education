# EDU-AUTH-GOOGLE-005 — Production Environment Verification & Deployment Preparation

**Sprint ID:** `EDU-AUTH-GOOGLE-005`  
**Title:** Google OAuth Production Environment Verification & Deployment Preparation  
**Date:** 2026-12-26  
**Branch:** `main` (Commit `d59f4b4`) — All uncommitted work preserved untouched; nothing staged, committed, pushed, or deployed.  
**Final Verdict:** **PARTIAL** — Local release allowlist, schema/migration reconciliation, typechecks, tests, and production build **PASS**; production hosting env verification and Google Console redirect URI/consent screen confirmations remain **BLOCKED** on owner verification.

---

## 1. Phase 1 — Backend Production Environment Verification

- **Hosting Access:** No signed-in Vercel/hosting account is connected to this workspace (`list_plugin_accounts`: none).
- **Status:** **BLOCKED (Requires Owner Confirmation in Production Hosting)**
- **Expected Production Values to Confirm:**
  - `GOOGLE_CLIENT_ID=791209012366-3pc4r58qql8q7p0ihl5n8s5odm9ss70r.apps.googleusercontent.com`
  - `GOOGLE_CLIENT_SECRET=<set in backend secrets, never exposed>`
  - `GOOGLE_CALLBACK_URL=https://online-global-education-web.vercel.app/api/v1/identity/google/callback`
  - `PUBLIC_WEB_URL=https://online-global-education-web.vercel.app`
  - `COOKIE_SECURE=true`

---

## 2. Phase 2 — Google Cloud Console Owner Confirmations

| Item | Status | Notes |
|---|---|---|
| Client ID `791209012366-3pc4r58qql8q7p0ihl5n8s5odm9ss70r.apps.googleusercontent.com` | **PASS** | Owner-supplied and verified in code |
| Production JS Origin (`https://online-global-education-web.vercel.app`) | **PASS** | Owner-confirmed |
| Localhost JS Origin (`http://localhost:3001`) | **BLOCKED** | Requires owner confirmation in Console |
| Production Redirect URI (`https://online-global-education-web.vercel.app/api/v1/identity/google/callback`) | **BLOCKED** | Must be added in Console alongside/replacing Supabase callback |
| Localhost Redirect URI (`http://localhost:3001/api/v1/identity/google/callback`) | **BLOCKED** | Requires owner confirmation in Console |
| OAuth Consent Screen Publishing Status | **BLOCKED** | Requires owner confirmation in Console |

---

## 3. Phase 3 — Git Safety Audit & Proposed Release Allowlist

### A. Exact Files Proposed for Release (`EDU-AUTH-GOOGLE-002..005`)
**Database & Prisma:**
- `infra/database/migrations/0039_edu_auth_google_provider.sql` *(applied to target DB per `EDU-AUTH-GOOGLE-004A`)*
- `services/api/prisma/schema.prisma`

**Backend (`services/api`):**
- `services/api/.env.example`
- `services/api/src/modules/identity/google-oauth.service.ts`
- `services/api/src/modules/identity/identity.controller.ts`
- `services/api/src/modules/identity/identity.module.ts`
- `services/api/src/modules/identity/identity.repository.ts`
- `services/api/src/modules/identity/identity.service.ts`
- `services/api/src/modules/identity/interfaces/identity.interfaces.ts`
- `services/api/src/modules/identity/tests/google-oauth.spec.ts`
- `services/api/src/modules/identity/tests/in-memory-identity.repository.ts`

**Frontend (`apps/web`):**
- `apps/web/src/components/auth.tsx`
- `apps/web/src/app/(public)/login/page.tsx`
- `apps/web/src/app/(public)/register/page.tsx`
- `apps/web/src/i18n/messages/{en,hi,es,fr,de}.ts`

**Evidence Reports (optional docs):**
- `docs/evidence/EDU-AUTH-GOOGLE-001/COMPLETION-REPORT.md`
- `docs/evidence/EDU-AUTH-GOOGLE-002/COMPLETION-REPORT.md`
- `docs/evidence/EDU-AUTH-GOOGLE-003/COMPLETION-REPORT.md`
- `docs/evidence/EDU-AUTH-GOOGLE-004A/COMPLETION-REPORT.md`
- `docs/evidence/EDU-AUTH-GOOGLE-004B/COMPLETION-REPORT.md`
- `docs/evidence/EDU-AUTH-GOOGLE-005/COMPLETION-REPORT.md`

### B. Excluded Unrelated Pre-Existing Working-Tree Changes (Preserved Untouched)
- `D apps/admin-web/src/components/tutors/Admin*.tsx` (6 deleted files)
- `M docs/evidence/EDU-ASSIGN-001/*.png`, `EDU-COURSE-002/*.png`, `EDU-COURSE-004/*.png`, `EDU-LIVE-001/*.png`, `EDU-PAR-005/screenshots/*.png`, `EDU-STUDENT-DASHBOARD-UI-001/screenshots/*.png`, `docs/frontend/screenshots/*.png`
- `?? SMTP-CONFIG-TEMPLATE.txt`
- No `.env` files, secrets, or generated build artifacts are in the release allowlist.

---

## 4. Phase 4 — Release Readiness Test Results

| Check | Status | Result |
|---|---|---|
| `@edu/api` `tsc --noEmit` | **PASS** | `0` errors |
| `@edu/api` Identity & Google OAuth Jest (`google-oauth.spec.ts`, `identity.service.spec.ts`, `identity.integration.spec.ts`, `edu012-identity-e2e.spec.ts`) | **PASS** | `4/4` suites, `17/17` tests passed |
| `@edu/web` `tsc --noEmit` | **PASS** | `0` errors |
| `@edu/web` Targeted Auth/API/i18n Vitest (`api.test.ts`, `apiUrl.test.ts`, `i18n.test.ts`, `rules.test.ts`, `signOut.test.ts`) | **PASS** | `5/5` files, `78/78` tests passed |
| `@edu/web` Production Build (`next build`) | **PASS** | Compiled cleanly, `116` routes built |

---

## 5. Remaining Blockers for Owner Authorization
1. Confirm `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, `PUBLIC_WEB_URL`, and `COOKIE_SECURE=true` are set in production backend hosting.
2. Confirm `/api/v1/identity/google/callback` redirect URIs (prod + localhost) and OAuth consent screen publishing status in Google Cloud Console.
3. Explicitly authorize staging & committing the exact release allowlist above and deploying to production.
