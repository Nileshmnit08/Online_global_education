# Performance evidence (throwaway local environment only)

## DB statements per logout (PostgreSQL `log_statement=all`, 8 logouts each)
| | Statements | Detail |
|---|---|---|
| Before (pre-change build) | 5 | guard read, BEGIN, UPDATE, COMMIT, INSERT |
| After | 2 | guard read, one atomic CTE (revoke + audit) |

(The harness counts included one extra marker line each: 6 vs 3.)

## Local API time (curl-like, node fetch, connection_limit=1, local DB)
Before: median 24.4 ms (min 9.7, max 38.5). After: median 38.9 ms (min 24.9, max 51.7).
**No local latency improvement was measured; the difference is within noise and run-to-run variation (separate DB instances).** The benefit is fewer statements, which matters mostly when each round trip is long (L6); that was NOT measured and is not claimed.

## Click → unauthenticated (real browser, real API, throwaway)
Click → login page: 77–127 ms across the four portals; equal to the logout response time here because the API is local. With the mocked API holding the response for 4 s the UI still left in under 2.5 s (test bound; it is local-instant by design).

## Requests per logout
1 logout request per click in all four portals (real and mocked), including double clicks. No refresh is issued by the logout itself except the silent revoke-only refresh when the access token is already expired.

## Cleanup / leaks
`storage` listener is added and removed in the effect; in-flight controller set is emptied at sign-out and per request; refresh timer unchanged. Unit test runs 3 login/logout cycles with no leftover requests. A heap/listener-count profile was NOT taken (NOT TESTED).
