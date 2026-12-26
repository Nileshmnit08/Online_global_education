# EDU-GOOGLE-CALLBACK-004 — Google OAuth Production Root Cause and Fix

**Date:** 2026-12-26
**Branch:** `main`, starting commit `ba2a61a` (equal to `origin/main`)
**Verdict:** **PARTIAL.** A defect that produces this symptom was reproduced and fixed locally. It is not yet confirmed as the cause in production, because no production log line has been read. Nothing was committed, pushed or deployed.

**Standards in force:** EDU-ENGINEERING-STANDARD-001 and EDU-ENGINEERING-QA-002. No waiver. Lint is BLOCKED (gap G-1).

## 1. Original issue
After Google consent, production redirects to `/login?google_error=failed`: "Could not complete Google sign-in. Please try again."

## 2. Production deployment evidence
| Check | Result | Evidence |
|---|---|---|
| API runs `ba2a61a` | PASS | GitHub commit status: `online-global-education-api` success, "Deployment has completed", 2026-12-26 |
| Web deployment | PASS | Same source, `online-global-education-web` success |
| `GET /google/status` | PASS | 200, `enabled: true`, request id `ed726ef2-a041-4713-bbf7-5014b9dda806` |
| `GET /google/start` (login and register) | PASS | 302 to Google, exact production `redirect_uri`, S256, state cookie `HttpOnly; Secure; SameSite=Lax` |
| Proxy forwards callback | PASS | `error=access_denied` → `google_error=cancelled`; bogus code and state → `google_error=failed` |
| Environment variable values | NOT TESTED | No Vercel access. `enabled: true` shows a client secret and a valid HTTPS callback URL are present, not that the secret is correct |

The bogus-callback probe leaves one `STATE_VALIDATION_FAILED` line in the API log at about 12:05 UTC. It is from this sprint, not from a user.

## 3. Root cause
### Production log diagnostic: BLOCKED
No Vercel log access from this workspace. **Stage, OAuth error code and request id of a real failed attempt are unknown.**

### What production data shows
Read-only aggregate query (read-only transaction, counts and schema facts only) against the database configured in `services/api/.env`:
- `authentication_providers`: 0 rows. `authentication_events`: no `GOOGLE_*` event.
- `STUDENT`, `PARENT`, `TUTOR` roles active; `users.password_hash` nullable.

So no attempt has reached session creation or the account-linking branch. The failure is at state validation, token exchange, ID-token validation, account lookup or account creation. This assumes the local `.env` points at the production database.

### Reproduced defect
`createGoogleUserWithProvider` ran in an interactive transaction with Prisma's default 5 s limit. Against a database in another region the transaction outlives the limit, Prisma raises `P2028`, the new account is rolled back and the callback reports failure. Every retry repeats it, because the account never gets created.

The earlier tests used an in-memory repository, so this path had never run against PostgreSQL.

Method: throwaway PostgreSQL 17 with all migrations, the compiled API services, a mocked Google, a TCP proxy adding round-trip delay, `pgbouncer=true&connection_limit=1`.

| Simulated round trip | Connectivity check | Create transaction | New user, before fix |
|---|---|---|---|
| 150 ms | ~795 ms | 4.0–4.2 s | success |
| 160 ms | ~938 ms | 4.7 s | success |
| 175 ms | not measured | 5.0 s | success (at the limit) |
| 200 ms | not measured | over 5 s | `ACCOUNT_CREATION_FAILED`, `P2028` |
| 250 ms | not measured | over 5 s | `ACCOUNT_CREATION_FAILED`, `P2028` |

### How close production is
`/api/v1/health` (one `SELECT 1`) took a median 1,123 ms against 384 ms for `/google/status` (no database), 8 requests each. The difference, about 740 ms, matches a simulated round trip of roughly 140–150 ms. That puts a warm production transaction near 3.7–4.1 s, about 1 s under the limit. A cold connection or a slow pooler can use that margin, but **this does not prove that production attempts exceeded it.**

### Not excluded
A wrong `GOOGLE_CLIENT_SECRET` (`invalid_client`) would look identical from outside. So would a state or ID-token failure.

## 4. Fix
| File | Change |
|---|---|
| `identity.repository.ts` | Sign-up transaction: `maxWait` 10 s, `timeout` 20 s |
| `identity.service.ts` | Database stage errors carry the Prisma error code |
| `google-oauth.service.ts` | `dbError` field and `prismaErrorCode()`, which accepts only `P####` |
| `identity.controller.ts` | Failure log adds `dbError=P####` |
| `tests/google-oauth.spec.ts` | Log carries the code and not the message |
| `tests/google-signup-transaction.spec.ts` (new) | Transaction options are passed |

All under `services/api/src/modules/identity/`. No frontend, schema, migration or environment change.

After the fix, new and returning users succeed at 150, 200, 250 and 400 ms.

## 5. Security impact
State, nonce, PKCE, ID-token and verified-email checks are unchanged. No account merging change. The log gains a fixed-format error code only; messages, which can quote row values, are not logged. A longer transaction holds the two advisory locks (Google subject and email) and the single pooled connection longer under slow conditions.

## 6. Automated tests
| Command (`services/api`) | Result |
|---|---|
| `npx tsc -p tsconfig.json --noEmit` | PASS |
| `npx jest src/modules/identity` | 27 passed, 0 failed, 19 skipped (database suites, no test database configured); 8 suites passed, 3 skipped |
| `npm run build` | PASS |
| Lint | BLOCKED (G-1) |
| Coverage | NOT VERIFIED (G-2) |

Jest reports a worker that did not exit gracefully (known gap G-12). Full regression suite and frontend tests were not run; no frontend file changed.

Covered by mocked tests in the identity suites: initiation, state, PKCE, token exchange errors, ID-token claims, verified email, linked login, new registration, unlinked-account protection, session creation and failure handling. Refresh and logout are covered by the existing identity tests. The harness additionally ran new and returning Google users against real PostgreSQL. No automated test drives a refresh or logout for a Google-created session.

## 7. Real end-to-end results
| Test | Result |
|---|---|
| New Google registration | NOT TESTED |
| Existing Google login | NOT TESTED |
| Existing account-linking protection | NOT TESTED |
| OAuth cancellation | NOT TESTED end to end (the callback route alone returns the cancellation redirect) |
| Session persistence | NOT TESTED |
| Logout | NOT TESTED |
| Login route | NOT TESTED end to end (start redirect verified) |
| Registration route | NOT TESTED end to end (start redirect verified) |

Reason: the fix is not deployed, and no test Google account or browser session is available here.

## 8. Next steps (owner)
1. Now, before any release: try Google sign-in once, then in Vercel open `online-global-education-api` → Logs and search for `Google OAuth callback failed`. Note the `stage`, `oauthError` and request id.
2. Read the result:
   - `ACCOUNT_CREATION_FAILED`: consistent with this defect; release the fix.
   - `GOOGLE_TOKEN_EXCHANGE_FAILED oauthError=invalid_client`: set `GOOGLE_CLIENT_SECRET` in the API project to the secret of the configured client id, then redeploy.
   - Any other stage: further diagnosis is needed; this fix does not address it.
3. Approve commit, push and deployment of the six files above and this report.
4. Run the end-to-end tests with a dedicated test account.

## 9. Remaining limitations
- A new Google sign-up takes about 8 s at production-like latency, and a returning sign-in about 4 s. The fix stops the rollback; it does not make the flow faster. Moving the API function region near the database (`hnd1`), as recommended in EDU-PAR-PERF-001, would address that.
- Email verification, account linking and session refresh were not re-measured for latency.
