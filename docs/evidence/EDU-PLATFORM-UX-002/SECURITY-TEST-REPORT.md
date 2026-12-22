# Security tests

Legend: U = web unit (mocked fetch), B = Playwright with mocked API, I = API integration (in-memory), D = API spec on throwaway PostgreSQL, R = real browser + real API + throwaway PostgreSQL.

| Requirement | Evidence | Result |
|---|---|---|
| Valid session revoked | D, R (active sessions 2→1 per portal, 1 LOGOUT event) | PASS |
| Expired access token | U (silent refresh used only to revoke, never shown as signed in) | PASS (mocked only) |
| Already-revoked session | I (replay → 401, no 2nd event), D, U (`already-ended`) | PASS |
| API unavailable | U (`unconfirmed`, stays signed out), B ×4 (lands on login, one retry) | PASS |
| Logout during refresh | U, B (late refresh cannot restore session) | PASS |
| In-flight requests | U (`SIGNED_OUT` abort) | PASS |
| Repeated clicks | U (1 request), B ×4 (1 request) | PASS |
| Back navigation | B ×4 (back → public page; forward → login; no account menu) | PASS |
| Direct protected route | B ×4, R ×4 (→ `login?next=`) | PASS |
| Another user's session untouched | D, I, R (bystander token still 200) | PASS |
| Cookies follow existing lifecycle | I (cleared by server response), R (cookie `edu_refresh_token` present before, absent after) | PASS |
| Old refresh token unusable | D, R (refresh after logout = 401) | PASS |
| No tokens in logs | `api.out` (Nest log) had 0 matches for `eyJ`, `Bearer `, `edu_refresh_token=`; PostgreSQL statement log 0 `eyJ`; logout response body has no token/session id (I) | PASS |

Not tested: production, live accounts, real email, multi-region latency.
Residual risk (by design, reported not hidden): if the background revoke never reaches the server (device offline), the server session lives until its normal expiry and the UI reports `unconfirmed`; the refresh cookie is cleared only when a logout response arrives. Local sign-out is unaffected.
