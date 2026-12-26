# EDU-AUTH-GOOGLE-003 — Completion Report

**Sprint ID:** `EDU-AUTH-GOOGLE-003`  
**Title:** Google OAuth Frontend Regression Closure  
**Date:** 2026-12-26  
**Branch:** `main` (Commit `d59f4b4`) — All existing uncommitted changes preserved untouched.  
**Final Verdict:** **PASS** — Zero failing frontend tests exist from `EDU-AUTH-GOOGLE-002`; the 2 non-passing tests reported (`649/651`) are pre-existing, intentionally skipped live-network tests in `apps/web/tests/apiUrl.live.test.ts`.

---

## 1. Investigation of Reported Non-Passing Tests (`649 passed | 2 skipped (651)`)

- **File:** `apps/web/tests/apiUrl.live.test.ts`
- **Both Skipped Test Cases:**
  1. `the fallback API address > answers /health with the API envelope`
  2. `the fallback API address > answers /courses/catalogue?status=PUBLISHED&page=1&limit=12 with the API envelope`
- **Exact Mechanism (`apps/web/tests/apiUrl.live.test.ts:5`):**
  `describe.skipIf(!process.env.CHECK_DEPLOYED_API)('the fallback API address', ...)`
- **Classification:** **Pre-existing environment-gated test** (not introduced by Google OAuth, not a code defect, and not a flaky test). It is intentionally off unless `CHECK_DEPLOYED_API=1` is set to probe the live deployed API.

---

## 2. Files Changed
- **None** (`0` application or test files modified; no Google OAuth regression exists to fix).

---

## 3. Verification Results

| Check | Status | Result |
|---|---|---|
| `apps/web` `tests/apiUrl.live.test.ts --reporter=verbose` | **SKIPPED (Expected)** | `1` file skipped, `2` tests skipped (`CHECK_DEPLOYED_API` unset) |
| Targeted Auth/API/i18n Regression (`vitest run tests/api.test.ts tests/apiUrl.test.ts tests/i18n.test.ts tests/rules.test.ts tests/signOut.test.ts`) | **PASS** | `5/5` files passed, `78/78` tests passed (`3.49s`) |
| Full `@edu/web` Vitest Suite (from `EDU-AUTH-GOOGLE-002`, unchanged code) | **PASS** | `68/69` files passed, `649/651` tests passed (`2` skipped in `apiUrl.live.test.ts`) |
| `@edu/web` Typecheck & Production Build (from `EDU-AUTH-GOOGLE-002`, unchanged code) | **PASS** | `tsc --noEmit` 0 errors; `next build` 116 routes |

---

## 4. Remaining Unrelated Failures / Notes
- Zero failing Vitest tests remain.
- Playwright browser E2E (`apps/web/e2e/register.spec.ts`) remains **NOT TESTED** against a live backend in this environment (`E2E_REGISTER` unset; port `3001` conflict in sandbox).
- Production Google OAuth activation still requires owner `GOOGLE_CLIENT_SECRET`, Google Cloud Console redirect URI registration, and applying `0039_edu_auth_google_provider.sql` (tracked in `EDU-AUTH-GOOGLE-002`).
