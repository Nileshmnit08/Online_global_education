# EDU-GOOGLE-REDIRECT-002 — Completion Report

**Sprint ID:** `EDU-GOOGLE-REDIRECT-002`  
**Title:** Fix Production Google OAuth Localhost Redirect  
**Date:** 2026-12-26  
**Branch:** `main` (Commit `5551633`) — All pre-existing uncommitted changes preserved untouched; no commits, pushes, or deployments performed.  
**Final Verdict:** **PASS (Local Code & Verification)** — Production activation still requires setting the backend Google OAuth env vars and deploying.

---

## 1. Root Cause Addressed
- `GoogleOAuthService` (`services/api/src/modules/identity/google-oauth.service.ts`) previously resolved `publicWebUrl` from `CORS_ORIGINS.split(',')[0]` or `'http://localhost:3001'` when `PUBLIC_WEB_URL` was unset, and `IdentityController` fell back to `'http://localhost:3001'`.
- In production (`online-global-education-api.vercel.app`), `isConfigured()` was `false` (missing `GOOGLE_CLIENT_SECRET`/`GOOGLE_CALLBACK_URL`) and `PUBLIC_WEB_URL` was unset, causing `/api/v1/identity/google/start` to redirect browsers to `http://localhost:3001/login?google_error=not_configured`.

---

## 2. Files Changed
- `services/api/src/modules/identity/google-oauth.service.ts`:
  - Added `parseValidOrigin(raw, isProduction)` and `isValidCallbackUrl(raw, isProduction)` (`PRIVATE_OR_LOCAL_HOST` regex + `https:` enforcement in production).
  - In production (`NODE_ENV === 'production' || VERCEL_ENV === 'production' || VERCEL === '1'`), `publicWebUrl` never falls back to localhost/private hosts (uses validated HTTPS `PUBLIC_WEB_URL`, else first non-localhost HTTPS `CORS_ORIGINS` entry, else `https://online-global-education-web.vercel.app`).
  - `isConfigured()` rejects `localhost` or non-HTTPS `GOOGLE_CALLBACK_URL` in production.
- `services/api/src/modules/identity/identity.controller.ts`:
  - Added `defaultWebUrl()` so controller fallbacks never resolve to `localhost` in production.
- `services/api/src/modules/identity/tests/google-oauth.spec.ts`:
  - Added comprehensive tests for production missing `PUBLIC_WEB_URL`, localhost in `CORS_ORIGINS`, localhost/HTTP `GOOGLE_CALLBACK_URL` rejection, valid production callback, unconfigured `/login` & `/register` redirects, malicious `x-forwarded-host`/`host` header immunity, and local development localhost preservation.

---

## 3. Security Controls
- Never trusts `Host` or `x-forwarded-host` headers for OAuth redirects.
- Rejects `localhost`, `127.*`, `0.0.0.0`, `::1`, private IPv4 ranges, and non-HTTPS URLs for `PUBLIC_WEB_URL` and `GOOGLE_CALLBACK_URL` in production.
- Preserves PKCE `S256`, signed `state`/`nonce` HttpOnly cookies, and `edu_refresh_token` first-party cookie attributes.

---

## 4. Tests & Actual Results

| Check | Status | Result |
|---|---|---|
| `@edu/api` `tsc --noEmit` | **PASS** | `0` errors |
| `google-oauth.spec.ts` | **PASS** | All production redirect, callback validation, header spoofing, and local dev cases passed |
| `identity.service.spec.ts`, `identity.integration.spec.ts`, `edu012-identity-e2e.spec.ts` | **PASS** | `4/4` suites, `18/18` tests passed |

---

## 5. Git Status & Remaining Production Blockers
- Only `google-oauth.service.ts`, `identity.controller.ts`, `google-oauth.spec.ts`, and this report were modified/created.
- **Remaining Production Blockers:**
  1. Deploy this fix to `online-global-education-api` (after owner-approved commit & push).
  2. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL=https://online-global-education-web.vercel.app/api/v1/identity/google/callback`, `PUBLIC_WEB_URL=https://online-global-education-web.vercel.app`, and `COOKIE_SECURE=true` in production API hosting, and register the callback URI in Google Cloud Console.
