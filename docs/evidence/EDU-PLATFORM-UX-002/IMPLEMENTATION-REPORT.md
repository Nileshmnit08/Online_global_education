# Implementation

## Frontend (all four portals share it)
- `apps/web/src/lib/api.ts`: `signOut()` ends the local session synchronously (epoch bump, `loggingOut` flag, abort of all tracked in-flight requests, `applyAuth(null)`), then revokes in the background. One shared pending promise, so repeated calls send one request. Logout request: old bearer token, `keepalive`, 8 s timeout. On 401 (expired access token) a silent refresh obtains a token used only to revoke and never applied to the UI. One retry after 1.5 s; a second failure yields `unconfirmed`. Never throws. `refreshSession()` returns null while signed out and discards any result that started before a sign-out. `applyAuth(non-null)` (a new login) re-enables everything. In-flight requests reject with `ApiError` code `SIGNED_OUT`.
- Outcome type `confirmed | already-ended | unconfirmed`; the UI never claims revocation unless the server confirmed it.
- `session.tsx`: `logout()` is immediate; exposes `loggedOut` and `revocation`; a `storage` listener signs other tabs out locally when the session hint disappears; login waits for any pending sign-out.
- `portal-shell.tsx`: after an explicit logout the guard redirects to the portal login page without `?next=`.
- Cookies are not deleted by script (httpOnly, path `/api/v1/identity`); the server's logout response clears it, as before.

## Backend
- `IdentityRepository.revokeSessionAndRecordEvent`: one atomic statement (data-modifying CTE) replacing UPDATE-in-transaction plus INSERT. The audit event is still awaited, durable and atomic with the revoke. No fire-and-forget, queue, Redis, migration or new table. `logout-all` unchanged.
- Idempotence: a revoked session's repeat logout is refused 401 by the JWT guard (existing behaviour, unchanged); the revoke only touches `revoked_at IS NULL`.

## Files
Modified: `apps/web/src/lib/api.ts`, `apps/web/src/lib/session.tsx`, `apps/web/src/components/portal-shell.tsx`, `services/api/src/modules/identity/{identity.repository.ts, identity.service.ts, interfaces/identity.interfaces.ts, tests/identity.integration.spec.ts, tests/in-memory-identity.repository.ts}`.
New: `apps/web/tests/signOut.test.ts`, `apps/web/e2e/logout-ux002.spec.ts`, `services/api/src/modules/identity/tests/logout.db.spec.ts`.
