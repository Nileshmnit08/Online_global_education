# EDU-WEB-037 — Security

## Fixed

**Missing role check.** `/tutors/me/*` profile, qualification, experience, language and document routes accepted any signed-in account. A student or parent could create and edit a tutor record for themselves (not anyone else's). The routes now require `TUTOR` or `TEACHER`. Production may already hold draft tutor records created this way; this was not checked.

## Added: change password

`POST /api/v1/identity/password/change`, on the existing password system (same hash, same policy). No second system, no schema change.

| Control | Behaviour |
|---|---|
| Sign-in required | 401 otherwise; the account comes from the token, no user id is accepted |
| Re-authentication | Current password required |
| Policy | 12–128 characters, not common, not the current one, confirmed |
| Guessing | 5 wrong passwords in 15 minutes blocks that account's changes; also throttled |
| Sessions | Every other session is revoked; the current one stays |
| Reset links | Outstanding ones are revoked |
| Audit | `PASSWORD_CHANGED` / `PASSWORD_CHANGE_FAILED` events; no password is stored or logged |
| Errors | A wrong current password is 400, so the browser does not treat it as an expired session |

The five-attempt count reads the latest 20 security events and is not atomic: parallel requests could get a few extra guesses, bounded by the request throttle.

## Checked

- Ownership: another tutor's qualification, experience and notification cannot be changed or read (tests).
- Admin-controlled fields such as verification status are rejected if sent.
- Error responses carry no database detail.
- No secrets, tokens or passwords added to code, logs or reports. Tests use synthetic accounts on throwaway databases.
- Production was only read, without signing in.

## Open

- Rate limits are keyed on the proxy address (shared between users). This weakens per-client throttling on sign-in and similar routes.
- Password reset by e-mail or SMS cannot be delivered (mock senders).
