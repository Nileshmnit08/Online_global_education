# 06 – Security and RBAC (preliminary, read-only)
- Preferences endpoints are `me` endpoints behind the JWT guard; user id comes from the token (`CurrentUser`), so cross-user writes are not possible by construction. Not yet tested with two users; NOT TESTED.
- `UpdatePreferencesDto` has `IsIn`/`IsString` validation; theme/font fields would extend it. Roles are not part of that DTO, so a preference call cannot change roles (to confirm by test).
- Access tokens are checked against the session row on every request (no cache), so a revoked session fails immediately. Logout-all revokes all rows for the user and does not touch other users' rows.
- Open items: `logout`/`logout-all` hit the DB three times each and have no rate limit beyond the global throttle; the refresh-after-logout race (report 01) is the one security-relevant defect found so far.
- Everything above is code reading only; no test was run in this sprint.