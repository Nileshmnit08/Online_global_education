# 01 – Logout root-cause audit (read-only, 2026-12-22)
Status: audit only. Nothing was changed, run against production, or measured on a realistic network. Engineering gate NOT satisfied (see DEVELOPMENT-READINESS-REPORT.md).

## Where logout lives
| Place | File:line | Behaviour |
|---|---|---|
| Session logic | `apps/web/src/lib/session.tsx:92-95` | `await api('/identity/logout', POST).catch(()=>{}); applyAuth(null);` |
| Sidebar button (all four portals) | `apps/web/src/components/portal-shell.tsx:216` | `logout().then(() => router.replace(admin ? '/admin/login' : '/login'))` |
| Settings pages | `components/account/settings.tsx:299` (student), `components/tutor/account/settings.tsx:162` | "Sign out of this device" = same call; "sign out everywhere" = `POST /identity/logout-all` then `applyAuth(null)` |
| Admin login | `components/admin-login.tsx:37` | calls `logout()` for a non-admin who signed in on the admin page |
| No-portal page | `app/no-portal/page.tsx:14` | same pattern |
Parent and tutor use the same shell button, so there is one handler, not four.

## Server path (`POST /api/v1/identity/logout`)
`identity.controller.ts:109` clears the refresh cookie, then `identity.service.ts:407`:
1. JWT strategy `validate` (`strategies/jwt.strategy.ts`): one DB read of session+user (`findAuthContext`), every authenticated request.
2. `revokeSession` (`identity.repository.ts:223`): one `UPDATE user_sessions`.
3. `recordAuthEvent` (`:238`): one `INSERT authentication_events`, awaited.
So **three sequential database round trips** before the response is sent, behind the web app's `/api/v1` proxy rewrite.

## Root cause (reasoned from code, NOT measured)
1. **The UI waits for the server.** `applyAuth(null)` (which clears the token, the React auth state, the query cache and the session hint) runs only after the POST settles, and `router.replace` only after that. Logout time = full server time, and on a hung or slow connection up to `REQUEST_TIMEOUT_MS = 25 000 ms` (`lib/api.ts:23`), during which the screen still looks signed in and the button can be pressed again (no in-flight guard).
2. **The server work is serial and includes a non-essential write.** The audit-event INSERT is awaited though the response does not depend on it. Earlier infra findings in this repo (EDU-PAR-PERF-001: API function in iad1, database in Tokyo, connection limit 1) make each statement a transoceanic round trip, so three serial statements plus the proxy hop plausibly cost on the order of a second or more. That is an inference; no live timing was taken (no live test accounts may be created).
3. **No cancellation of background traffic.** Open TanStack queries and the proactive refresh timer (`session.tsx:46`) are not stopped before the request, and `queryClient.clear()` runs only in the auth listener, after the response.

## Race to fix, not yet reproduced
`request()` in `lib/api.ts:~170` retries any 401 by calling `refreshSession()`. A background request that returns 401 around the time of logout can start a refresh with the still-valid refresh cookie before the logout response clears it, and `applyAuth(result)` would restore the session the user just ended. It needs a "logging out" flag that makes `refreshSession` a no-op and an AbortController for in-flight calls. Mark: suspected, needs a test.

## Not yet measured (required by the brief)
Click→local-state-clear, click→login page, backend revocation time, total flow. Only possible against a controlled environment with injected latency; local-only numbers would not represent production. NOT TESTED.