# EDU-AUTH-GOOGLE-002 — Completion Report

**Sprint ID:** `EDU-AUTH-GOOGLE-002`  
**Date:** 2026-12-26  
**Branch:** `main` (Commit `d59f4b4`) — All pre-existing uncommitted changes preserved untouched.  
**Final Verdict:** **PARTIAL** — Local implementation, typecheck, unit/integration tests, and Next.js production build **PASS**; production activation remains **BLOCKED** on owner environment secrets (`GOOGLE_CLIENT_SECRET`), Google Cloud Console redirect URI setup, and owner-approved execution of `0039_edu_auth_google_provider.sql` against the target database.

---

## 1. Files Changed

### Backend (`services/api`)
- `services/api/prisma/schema.prisma`: Added `AuthenticationProvider` model (`@@map("authentication_providers")`) and `authenticationProviders` relation on `User`.
- `infra/database/migrations/0039_edu_auth_google_provider.sql` (new): Forward-only additive migration (`provider_email`, `email_verified`, `uq_authentication_providers_user_provider`, `idx_authentication_providers_user_id`).
- `services/api/.env.example`: Documented `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, `PUBLIC_WEB_URL`, and `COOKIE_SECURE`.
- `services/api/src/modules/identity/interfaces/identity.interfaces.ts`: Added `AuthenticationProviderRecord`, `CreateGoogleUserInput`, and provider-linking repository contract methods.
- `services/api/src/modules/identity/identity.repository.ts` & `tests/in-memory-identity.repository.ts`: Implemented `findProviderLink`, `findUserProviderLink`, `linkProviderAccount`, and `createGoogleUserWithProvider` (with `pg_advisory_xact_lock` concurrency guard).
- `services/api/src/modules/identity/google-oauth.service.ts` (new): Implemented PKCE (`S256`), signed state/nonce/link cookies, Google token exchange, and RS256 JWKS signature & claims verification (`iss`, `aud`, `exp`, `nonce`, `sub`, `email_verified`).
- `services/api/src/modules/identity/identity.service.ts`, `identity.controller.ts`, `identity.module.ts`: Added `GET /api/v1/identity/google/status`, `GET /api/v1/identity/google/start`, `GET /api/v1/identity/google/callback`, and `POST /api/v1/identity/google/link`.
- `services/api/src/modules/identity/tests/google-oauth.spec.ts` (new): Comprehensive OAuth, PKCE, RS256 JWKS, account linking, refresh rotation, logout revocation, cancellation, and suspended-user tests.

### Frontend (`apps/web`)
- `apps/web/src/components/auth.tsx`: Added `GoogleSignInButton` (official Google icon, loading spinner, duplicate-click guard).
- `apps/web/src/app/(public)/register/page.tsx`: Added `Continue with Google` above email registration form, passing selected self-registration role (`STUDENT`, `TUTOR`, `PARENT`).
- `apps/web/src/app/(public)/login/page.tsx`: Added `Continue with Google` above email login, handles `google=authenticated|registered` via `retry()` (`refreshSession()`), routes new students to `/student/profile/edit?onboarding=google`, and completes `POST /api/v1/identity/google/link` after password login when `google_link=required`.
- `apps/web/src/i18n/messages/{en,hi,es,fr,de}.ts`: Added `auth.google.*` translations.

---

## 2. Database & Prisma Changes
- `prisma generate` executed cleanly (`Prisma Client v5.22.0`).
- `0039_edu_auth_google_provider.sql` created and reconciled with `AuthenticationProvider` in `schema.prisma` (forward-only, idempotent `IF NOT EXISTS`).

---

## 3. OAuth Callback & Proxy Verification
- Inspected `apps/web/next.config.ts`: `rewrites()` proxies `/api/v1/:path*` → `${API_URL}/api/v1/:path*`.
- Therefore, `https://online-global-education-web.vercel.app/api/v1/identity/google/callback` (and `http://localhost:3001/api/v1/identity/google/callback` locally) keeps `edu_google_oauth`, `edu_google_link`, and `edu_refresh_token` HttpOnly cookies strictly first-party (`sameSite: 'lax'`, `httpOnly: true`, `secure: COOKIE_SECURE`).

---

## 4. Security Controls Implemented
- PKCE `S256` + cryptographic `state` + `nonce` bound in signed HttpOnly cookie (`edu_google_oauth`, 10-min TTL, cleared immediately on callback).
- RS256 ID-token signature verified against `https://www.googleapis.com/oauth2/v3/certs` JWKS; enforces `iss`, `aud === GOOGLE_CLIENT_ID`, `exp`, `nonce`, `sub`, and `email_verified === true`.
- **No silent auto-merge:** Matching email/password accounts require password authentication first (`google_link=required`), then explicit `POST /api/v1/identity/google/link` verified against `user.normalizedEmail === linkPayload.email`.
- Role escalation blocked (`PERMITTED_SELF_REGISTER_ROLES` only; never assigns roles from Google claims).
- Concurrent duplicate account creation prevented via `pg_advisory_xact_lock` on `(providerCode, providerSubject)` and `normalizedEmail`.

---

## 5. Tests & Actual Results

| Test Scenario / Suite | Status | Evidence |
|---|---|---|
| New Google registration (`Case C`) | **PASS** | `google-oauth.spec.ts` |
| Existing linked Google login (`Case A`) | **PASS** | `google-oauth.spec.ts` |
| Existing email/password linking after auth (`Case B`) | **PASS** | `google-oauth.spec.ts` |
| Rejection of unauthorized automatic account merging | **PASS** | `google-oauth.spec.ts` (`outcome === 'link_required'`, no session issued) |
| Invalid state, OAuth cancellation, invalid/unverified token | **PASS** | `google-oauth.spec.ts` (bad sig, iss, aud, exp, nonce, `email_verified: false`, `access_denied`) |
| Duplicate provider identity & suspended user | **PASS** | `google-oauth.spec.ts` (`ConflictException`, `ForbiddenException`) |
| Refresh rotation & logout session invalidation | **PASS** | `google-oauth.spec.ts` |
| Existing registration, login, OTP/session regression | **PASS** | `identity.service.spec.ts`, `identity.integration.spec.ts`, `edu012-identity-e2e.spec.ts` (`4/4` suites, `17/17` tests passed) |
| `@edu/api` Typecheck (`tsc --noEmit`) | **PASS** | `0` errors |
| `@edu/web` Typecheck, Vitest (`68/69` files, `649/651` tests) & `next build` (116 routes) | **PASS** | `web_tc=0`, `web_vt=0`, `web_build=0` |
| Live Google Cloud Console & Production Proxy Flow | **BLOCKED / NOT TESTED** | Requires owner `GOOGLE_CLIENT_SECRET`, Console redirect URI setup, and live DB migration |

---

## 6. Environment Configuration Required (Owner)
- Backend hosting: set `GOOGLE_CLIENT_ID=791209012366-3pc4r58qql8q7p0ihl5n8s5odm9ss70r.apps.googleusercontent.com`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL=https://online-global-education-web.vercel.app/api/v1/identity/google/callback`, `PUBLIC_WEB_URL=https://online-global-education-web.vercel.app`, `COOKIE_SECURE=true`.
- Google Cloud Console: add `https://online-global-education-web.vercel.app` & `http://localhost:3001` to Authorized JavaScript origins, and `https://online-global-education-web.vercel.app/api/v1/identity/google/callback` & `http://localhost:3001/api/v1/identity/google/callback` to Authorized redirect URIs.

## 7. Migration Application Status
- `infra/database/migrations/0039_edu_auth_google_provider.sql`: **CREATED — NOT APPLIED** to production/live Supabase (per strict restriction; requires owner execution/approval).

## 8. Git Status & Outstanding Blockers
- All pre-existing uncommitted changes preserved untouched; no commits, pushes, merges, or deployments performed.
- Blockers for production activation: `GOOGLE_CLIENT_SECRET`, Google Cloud Console URI registration, and applying `0039_edu_auth_google_provider.sql`.

## 9. Final Verdict
- **PARTIAL** (Implementation and local unit/integration/build verification **PASS**; production activation **BLOCKED** on owner credentials, Google Console redirect URIs, and DB migration execution).
