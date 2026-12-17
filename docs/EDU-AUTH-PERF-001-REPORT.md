# EDU-AUTH-PERF-001 — Authentication Refresh & Admin Shell Performance

Sprint state: **code complete locally, not committed, not pushed, not deployed, no migration.** Waiting for authorization before any next step.

Evidence: [docs/evidence/EDU-AUTH-PERF-001/](evidence/EDU-AUTH-PERF-001/).

## 1. Summary

Every full page load in every portal restores the session with `POST /identity/refresh` **before any other request can start**. That call ran 6 sequential database statements. In production each statement costs ≈0.77 s, because the functions run in iad1 and the database is in Tokyo.

Refresh now runs **1 statement**, so simulated production p50 fell from 4.6 s to 0.77 s. The admin shell's permission lookup, the user lookups (login, profile, refresh fallback) and the permission guard used by `@RequirePermissions` endpoints were each reduced to one statement too.

There was no schema change, no new cache, and no change to any refusal or security behaviour.

## 2. Method and data labels

The method is the same as [EDU-TUTORS-PERF-001](EDU-TUTORS-PERF-001-COMPLETION-REPORT.md):
- **Lab:** a local production build against a disposable PostgreSQL 17 with synthetic data and `connection_limit=1`.
- **Simulated:** the lab with a calibrated 0.77 s per database round trip, matching the measured production `/health` cost.
- **Statement counts** come from the PostgreSQL statement log in direct mode. Under simulated latency, concurrent background work leaks into the log window, so those counts are not used.
- **Not measured:** authenticated production and field data. They are **BLOCKED**: there are no credentials, and no account may be created on live Supabase.

## 3. Root causes (measured)

| Request | Statements before | Why |
|---|---|---|
| `POST /identity/refresh` | 6 | The session, then the user, then its role assignments, then the roles (a Prisma relation include is one statement per level), then the rotation update, then the audit insert |
| `GET /authorization/me` (permission cache miss) | 8 | The auth check, then role assignments twice (2 statements each), then the full role listing: every role, every role's permissions, and a count of every role's users |
| `GET /authorization/me` (cache hit) | 3 | The auth check plus role assignments (2) |
| `@RequirePermissions` guard (cache miss) | +4 on top of the endpoint | The same assignment read and full role listing. The cache is in-memory per instance with a 60 s life, so serverless cold instances miss it. |
| `GET /users/me/profile` | 5 | The auth check, then the user, assignments and roles (3), then the profile |
| `POST /identity/login` | 6 | User lookup (3), then create session, then set its token, then the audit insert |

## 4. Changes

All changes are in `services/api`. No web code changed.

- **[identity.repository.ts](../services/api/src/modules/identity/identity.repository.ts)**
  - User lookups by id, email or mobile number are one statement: the user plus its live roles, with the same `isLiveRole` rule and the same exclusion of deleted users.
  - New `rotateRefreshSession` method. One data-modifying statement:
    1. Rotates the session only if it is the named session for the named user, still holds the presented token hash, is neither revoked nor expired, and belongs to an active, undeleted account.
    2. Inserts the `TOKEN_REFRESHED` audit event.
    3. Returns the user with its live roles.
- **[identity.service.ts](../services/api/src/modules/identity/identity.service.ts)**
  - `refresh()` signs the new refresh token first (it only names the user and session, both taken from the verified token), then makes the one-statement rotation, then signs the access token.
  - When nothing was rotated, the **previous checks run unchanged** to pick the answer:
    - Revoked or expired: 401.
    - Token reuse: every session of the user is revoked, `REFRESH_TOKEN_REUSE_DETECTED` is recorded, and the answer is 401.
    - Inactive or deleted account: 401.
  - Signing is split into `signAccessToken` and `signRefreshToken`. `issueTokenPair` uses both and is unchanged for login and register.
- **[authorization.repository.ts](../services/api/src/modules/authorization/authorization.repository.ts)**
  - `getUserRoles` is one statement, newest first as before.
  - New `getEffectivePermissionCodes(userId, roleKey)`: one statement over live assignments of active roles.
- **[permission.service.ts](../services/api/src/modules/authorization/permission.service.ts)**: uses the new lookup. The cache, its 60 s life and its invalidation are unchanged.
- **Interfaces and in-memory test repositories:** updated to match.
- **[session-refresh.db.spec.ts](../services/api/src/modules/identity/tests/session-refresh.db.spec.ts)** (new): 10 real-database tests (§7).

**Behaviour note (stricter, not looser).** The old refresh read the token, then wrote the new one, so two requests presenting the same token at the same moment could both succeed. Now exactly one succeeds. The other is treated as reuse, exactly as a later replay always was. Browsers were already protected: tabs serialize refresh with a Web Lock, and in-tab calls share one promise.

## 5. Results

### 5.1 Statements per request (lab, direct DB, including the auth check where it applies)

| Request | Before | After |
|---|---|---|
| **Refresh** | **6** | **1** |
| `/authorization/me`, permission cache miss | 8 | **3** |
| `/authorization/me`, cache hit | 3 | **2** |
| `/users/me/profile` | 5 | **3** |
| Login | 6 | **4** |
| Notification unread count | 5 | 5 (not changed, §8) |

### 5.2 Simulated production p50 (ms)

| Request | Before | After |
|---|---|---|
| **Refresh** (14 samples) | **4,599** | **774** |
| `/authorization/me`, cache miss (1 sample each) | 10,739 | 4,572 |
| `/authorization/me`, cache hit | 2,298 | 1,532 |
| `/users/me/profile` | 3,847 | 2,299 |
| Login (5 samples) | 4,974 | 3,245 |
| Unread count | 1,547 | 1,535 |

### 5.3 Lab p50 (ms, direct DB)

| Request | Before | After |
|---|---|---|
| Refresh | 17.2 | 15.2 |
| `/authorization/me`, cache hit | 14.4 | 14.4 |
| `/users/me/profile` | 9.8 | 15.5 |
| Unread count | 9.9 | 15.6 |

Locally the database is under a millisecond away, so these differences are noise. The gain only shows at production distances.

### 5.4 Full page load (modeled from the measured parts above)

The hard-load path for `/admin/tutors` is: shell HTML (≈0.3 s, measured in production), then refresh, then the page's own requests in parallel (the list is ≈1.6 s simulated, from EDU-TUTORS-PERF-001).

| | Before | After |
|---|---|---|
| Hard load until tutor rows show | ≈0.3 + 4.6 + 1.6 = **≈6.5 s** | ≈0.3 + 0.77 + 1.6 = **≈2.7 s** |

The same 3.8 s saving applies to every full load or reload of every portal page, for every role.

## 6. Browser regression (lab)

From `shell-check-after.json`:
- Admin login reaches `/admin/dashboard`.
- A hard load of `/admin/tutors` shows rows. A hard reload restores the session with **one** refresh and shows rows again.
- The account menu shows the user and the "Platform Admin" label.
- The sidebar shows 21 entries.
- Client navigation to Students works.
- Logout returns to login, and afterwards `/admin/tutors` redirects to login.

The only console error in the whole run is `GET /favicon.ico 404`. This is **the unidentified console 404 from EDU-TUTORS-PERF-001**: the web app has no favicon. It was left alone because adding brand assets is outside this sprint.

## 7. Quality gates

| Gate | Result | Evidence |
|---|---|---|
| Refresh is 1 statement | **PASS** | results-auth-after.json; the statement log trace shows one statement |
| Refresh p95 < 500 ms (lab) | **PASS** | 38.4 ms |
| Refresh p95 < 500 ms (production) | **FAIL** (simulated) | p50 774 ms. One statement at ≈0.77 s is the floor while the functions stay in iad1 |
| Hard load < 2 s (production) | **FAIL** (modeled) | ≈2.7 s, down from ≈6.5 s. The rest is region latency (§9) |
| Token reuse still revokes all sessions | **PASS** | DB spec: reuse test checks 0 live sessions and 1 audit event; bench `reusedToken: 401` |
| Revoked, expired, suspended and deleted accounts refused; nothing rotated or audited | **PASS** | DB spec, 2 tests (4 cases) |
| Two refreshes with the same token: exactly one succeeds | **PASS** | DB spec |
| Access-token tokens refused at refresh; garbage refused | **PASS** | DB spec |
| Refresh audit event matches before (ip, userAgent, sessionId) | **PASS** | DB spec |
| User lookups identical to the old include, incl. revoked/expired roles excluded | **PASS** | DB spec, compared field by field with the old Prisma include |
| Effective permissions identical (all roles, one role, inactive role, revoked/expired assignments, unknown user) | **PASS** | DB spec, compared with the old algorithm |
| `getUserRoles` identical (fields and order) | **PASS** | DB spec |
| Existing identity DB spec (auth-context) | **PASS** | 4/4 |
| API type check / build | **PASS** | `tsc --noEmit` clean; `npm run build` succeeded |
| API unit tests | **PASS** | 94 suites / 408 tests, same as before |
| All DB suites | **PASS** (no new failures) | See note 1 below |
| Browser regression | **PASS** | §6 |
| No secrets in code, logs or evidence | **PASS** | Evidence scanned. Credentials appear only in scratchpad scripts. |
| Web tests | **NOT RUN** | No web code changed in this sprint |
| Lint | **BLOCKED** | No lint setup in the repository |
| Authenticated production / field data | **BLOCKED** | No credentials, no RUM |

**Note 1 (all DB suites).** I ran every DB suite on clean throwaway databases twice: once with this sprint's changes, and once with your working tree minus only this sprint's files. The failures were the same in both runs, in kind and number. Two causes cover all of them:
- **409 "This application is draft…":** comes from the uncommitted ADMIN-USERS-002 changes in `tutors.service.ts`, as already recorded in EDU-TUTORS-PERF-001.
- **"An administrator already exists":** suites that each bootstrap the first admin collide when they share one database.

There was one difference. `seed-catalog.db.spec` failed in the full run with these changes. Alone, on a fresh database, it passes 3/3. It depends on run order: courses left by earlier suites. It touches no authentication code.

## 8. Not changed (findings)

- **The admin bell calls `/students/me/notifications/unread-count`.** It runs the notification sync (5 statements, then later in the background). It doesn't block page content, and the sync is a deliberate design from an earlier sprint.
- **`/users/me/profile` is fetched by the shell** only to show a name. It runs in parallel and doesn't block content.
- **Login is still 4 statements:** user lookup, then create session, then set its token, then audit. It could be 2 by giving the session its id in the API, but login is not on the per-page path.
- **The per-request auth check (1 statement on every authenticated call) stays uncached on purpose**, so that a revoked session or a suspended account is refused on the very next request.
- **No favicon** (§6).

## 9. Recommendations (need approval)

| Change | Expected benefit | Approval needed |
|---|---|---|
| Move the Vercel functions to hnd1 (Tokyo), next to the database | Every statement drops from ≈0.77 s to tens of ms. Refresh would fall to roughly 0.3 s and a hard load under 2 s. This is the only remaining way to meet the production targets. | Region change |
| Index proposal from EDU-TUTORS-PERF-001 | Unchanged | Migration |
| Make login 2 statements | ≈1.5 s off sign-in in production | Next sprint |
| Add a favicon | Removes the console 404 | Brand asset |

## 10. Files changed

Modified:
- `services/api/src/modules/identity/identity.repository.ts`
- `services/api/src/modules/identity/identity.service.ts`
- `services/api/src/modules/identity/interfaces/identity.interfaces.ts`
- `services/api/src/modules/identity/tests/in-memory-identity.repository.ts`
- `services/api/src/modules/authorization/authorization.repository.ts`
- `services/api/src/modules/authorization/interfaces/authorization.interfaces.ts`
- `services/api/src/modules/authorization/tests/in-memory-authorization.repository.ts`
- `services/api/src/modules/authorization/permission.service.ts`

Added:
- `services/api/src/modules/identity/tests/session-refresh.db.spec.ts`
- `docs/EDU-AUTH-PERF-001-REPORT.md`
- `docs/evidence/EDU-AUTH-PERF-001/*`

Not changed: schema, migrations, environment, deployment, region, web app.
