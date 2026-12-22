# EDU-PAR-API-FIX-01 — "property sections should not exist"

Date: 2026-12-21 · HEAD `86bb013` (pushed) · This report's code change: **test only, uncommitted**

## 1. Root cause (most probable, not directly observed in production)

- **Endpoint:** `GET /api/v1/parents/me/dashboard?sections=overview,upcoming[&studentId=…]`
  (`ParentsController.getParentDashboardHome`, query DTO `MonitoringQueryDto`).
- **Message:** `property sections should not exist` is the exact message of the API's global
  `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })` (`services/api/src/main.ts:30-31`) for a query field
  the DTO does not declare. HTTP 400.
- **`sections` is an intended feature, not an obsolete field.** It was added in `86bb013` (EDU-PAR-PERF-001): the web
  dashboard asks only for the two sections it shows. The DTO, service and web call all agree in `86bb013`.
- **Contract mismatch is therefore a deployment mismatch.** The API that produces this error is a build **older than
  `86bb013`**, whose `MonitoringQueryDto` has no `sections`. The new web build sends the field to it. Either the API
  deploy for `86bb013` has not finished or has failed, or the web deployed first.
- **My earlier statement was wrong.** After pushing I said the web and API could deploy in either order. That holds
  only for an API-first order. A **new web in front of an old API is rejected by the strict pipe**. This is a
  rollout-ordering flaw in my hotfix, not a flaw in the code once both halves are live.

**What I could not verify:** which API deployment is live. Unauthenticated calls get 401 before validation
(`?sections=…` and `?bogus=1` both returned 401), and I have no Vercel access or production login. So the diagnosis
rests on the code and the pipe's behaviour, not on a captured production request. Capturing it (Network tab → the
failing request → response body) would confirm it.

## 2. Contracts

| | Request | Result |
|---|---|---|
| Old API (before `86bb013`), new web | `GET …/dashboard?sections=overview,upcoming` | **400** `property sections should not exist` |
| New API, new web (current code) | same | 200; `overview` and `upcomingActivities` built, the other sections `null` |
| New API, unknown field | `?bogus=1` | 400 `property bogus should not exist` |
| New API, bad value | `?sections=overview,nonsense` | 400 (regex allow-list) |
| Any API, no `sections` | `GET …/dashboard` | 200, all sections, as before |

## 3. Fix

No code change to the contract is needed or made: `sections` is declared and validated; the whitelist and
`forbidNonWhitelisted` are untouched; no duplicate endpoint. The fix is **operational: get the API build containing
`86bb013` live.**

1. In Vercel, open the **API** project's Deployments. Check the deployment for `86bb013`:
   - Failed: read its build log and send it to me.
   - Queued or building: wait for it.
   - Not created: redeploy `main`.
2. Confirm: the failing request returns 200.

Local checks suggest a failed build is unlikely: `tsc` and `npm run build` both succeeded on this code.

If the dashboard must work **before** the API is fixed, the only options are rolling the web back to the previous
deployment (promote the last web deployment, which does not send `sections`), or making the web page tolerate a 400
by retrying without `sections`. I have not done the second: it would hide a deployment problem and add a code path
that needs removing later.

**Rule going forward:** deploy the API first for any new query field or body field, while the web is still compatible.

## 4. Tests actually run

| Check | Result |
|---|---|
| `parent-monitoring.integration.spec.ts` (HTTP, strict pipe) with new assertions: `sections` accepted (200, other sections `null`), `?bogus=1` → 400 `bogus should not exist`, `sections=overview,nonsense` → 400 | **pass** |
| Earlier today (EDU-PAR-PERF-001): parents jest 19 passed; mocked dashboard Playwright 47 passed (no child, one child, several, cards, notifications, child profile, settings, fees, messaging, three widths); local production-shaped live spec 16 passed | pass |
| Other endpoints sharing `MonitoringQueryDto` | They declare no `sections` use and are unchanged. The DTO now accepts the optional field on them and ignores it. |

**Not tested:** production (no credentials, no deployment access). No production data was read or written.

## 5. Performance (Phase 4)

- A rejected request is a 400 raised before any database work, so a mismatch costs no database connections.
- React Query does not retry 4xx, so there is no repeated failing request. The dashboard fails once and shows the page's
  error state.
- No new effects, listeners or polling were added; `useApi` aborts on unmount as before. No memory or rendering change
  (the page change is one query string).
- Latency figures are in `docs/evidence/EDU-PAR-PERF-001/COMPLETION-REPORT.md` (simulated, not production).

## 6. Files modified

- `services/api/src/modules/parents/tests/parent-monitoring.integration.spec.ts`: new assertions (test only).
- No production files changed. Nothing committed.
