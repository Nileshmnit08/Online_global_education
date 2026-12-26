# EDU-AUTH-GOOGLE-004B — Google OAuth Production Configuration Readiness Audit

**Sprint ID:** `EDU-AUTH-GOOGLE-004B`  
**Title:** Google OAuth Production Configuration Readiness Audit  
**Mode:** READ-ONLY AUDIT  
**Date:** 2026-12-26  
**Branch:** `main` (Commit `d59f4b4`) — All uncommitted work preserved untouched.  
**Final Verdict:** **BLOCKED** — Code-level proxy and security controls **PASS**, but production backend hosting env vars, Google Cloud Console redirect URIs/consent screen, and Vercel production deployment of `EDU-AUTH-GOOGLE-002` cannot be verified / are not yet deployed.

---

## 1. Google Cloud Console

| Item | Status | Notes / Evidence |
|---|---|---|
| Correct OAuth Web Client ID | **PASS** | `791209012366-3pc4r58qql8q7p0ihl5n8s5odm9ss70r.apps.googleusercontent.com` configured in `google-oauth.service.ts` & `.env.example` |
| Production JavaScript Origin (`https://online-global-education-web.vercel.app`) | **PASS (Reported by Owner)** | Owner confirmed `https://online-global-education-web.vercel.app` |
| Localhost JavaScript Origin (`http://localhost:3001`) | **NOT TESTED / BLOCKED** | Requires owner verification in Google Cloud Console |
| Production Callback URI (`https://online-global-education-web.vercel.app/api/v1/identity/google/callback`) | **BLOCKED** | Owner reported `https://jrbuinhzbfobmxaeahlm.supabase.co/auth/v1/callback` (Supabase Auth); NestJS callback `/api/v1/identity/google/callback` must be added in Google Cloud Console |
| Localhost Callback URI (`http://localhost:3001/api/v1/identity/google/callback`) | **BLOCKED** | Requires owner verification in Google Cloud Console |
| OAuth Consent Screen & Publishing Status | **BLOCKED** | Not accessible from this workspace; requires owner verification in Google Cloud Console |

---

## 2. Backend Hosting & Local `.env`

| Variable | Local `services/api/.env` | Production Backend (`online-global-education-api.vercel.app`) |
|---|---|---|
| `GOOGLE_CLIENT_ID` | **NOT SET** (`present=False`; code defaults to owner Client ID) | **BLOCKED / NOT VERIFIED** (requires owner Vercel/host env check) |
| `GOOGLE_CLIENT_SECRET` | **NOT SET** (`present=False`) | **BLOCKED / NOT VERIFIED** (required for token exchange; never expose) |
| `GOOGLE_CALLBACK_URL` | **NOT SET** (`present=False`) | **BLOCKED / NOT VERIFIED** (must be `https://online-global-education-web.vercel.app/api/v1/identity/google/callback`) |
| `PUBLIC_WEB_URL` | **NOT SET** (`present=False`; falls back to first `CORS_ORIGINS` / `http://localhost:3001`) | **BLOCKED / NOT VERIFIED** (must be `https://online-global-education-web.vercel.app`) |
| `COOKIE_SECURE` | **PASS** (`present=True`) | **BLOCKED / NOT VERIFIED** (must be `true` in production HTTPS) |

---

## 3. Vercel & Proxy Configuration

| Item | Status | Evidence |
|---|---|---|
| Production Domain | **PASS** | `https://online-global-education-web.vercel.app` (`apiUrl.ts`: `DEPLOYED_API_URL = 'https://online-global-education-api.vercel.app'`) |
| `/api/v1/:path*` Rewrite to NestJS API Origin | **PASS** | `apps/web/next.config.ts:24` rewrites `/api/v1/:path*` → `${resolveApiUrl(process.env)}/api/v1/:path*` |
| No Conflicting Frontend API Route | **PASS** | `apps/web/src/app/api` does not exist (`Test-Path` = `False`) |
| Production Deployment of `EDU-AUTH-GOOGLE-002` | **BLOCKED** | `EDU-AUTH-GOOGLE-002` code is uncommitted locally (per sprint restriction) and not yet deployed to Vercel |

---

## 4. Security Verification (Code-Level)

| Control | Status | Evidence |
|---|---|---|
| OAuth `state`, `nonce`, and PKCE `S256` Validation | **PASS** | `google-oauth.service.ts` (`createAuthorizationRequest`, `verifyStateCookie`, `verifyIdToken`) |
| Callback URL Consistency | **PASS** | Both initiation and token exchange use `this.callbackUrl` (`GOOGLE_CALLBACK_URL`) |
| `HttpOnly`, `Secure`, `SameSite` Cookie Settings | **PASS** | `identity.controller.ts`: `edu_google_oauth`, `edu_google_link`, and `edu_refresh_token` all set `httpOnly: true`, `secure: this.cookieSecure`, `sameSite: 'lax'` |
| No Credentials in Frontend Bundles or Logs | **PASS** | `GOOGLE_CLIENT_SECRET` count in `apps/web/src` = `0`; no tokens/secrets logged |
| Redirect Allowlisting | **PASS** | `sanitizeNextPath` in `google-oauth.service.ts` rejects non-`/` or `//` or `://` paths; redirects always prefixed with `PUBLIC_WEB_URL` |
