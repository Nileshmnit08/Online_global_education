# Root causes

1. **Logout was server-gated (L1, L2).** The UI stayed "authenticated" until the API answered; a slow or unreachable API (25 s timeout) kept the user on a protected page.
2. **No single-flight (L3).** Each click issued another request.
3. **Stale work could undo a sign-out (L7).** In-flight requests were not cancelled, and a refresh that finished after sign-out called `applyAuth(result)`, restoring the session.
4. **Other tabs were not told.** The session is one shared cookie, so a tab that did not sign out kept a live-looking UI.
5. **Redirect carried `?next=` after an explicit logout**, sending the next login back to the page just left.
6. **Backend did 5 statements for logout (L5):** guard read plus a revoke transaction (BEGIN/UPDATE/COMMIT) plus a separate audit INSERT.
7. **L6 (distance to the database)** multiplies every round trip; it is an infrastructure matter and is out of scope.
