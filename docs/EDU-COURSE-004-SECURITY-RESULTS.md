# EDU-COURSE-004 — Security Results

All checks ran over real HTTP against the real app and an isolated PostgreSQL (see `EDU-COURSE-004-API-VERIFICATION.md`). Provider = simulated; no live AI.

## Required checks

| Requirement | Test | Result |
|---|---|---|
| Unauthenticated users cannot generate | POST generate, no token → 401; GET status → 401 | PASS |
| Students cannot reach tutor endpoints | student → 403 on generate and status | PASS |
| Non-tutor roles cannot use them | Super Admin without a tutor role → 403 | PASS |
| Tutor A cannot generate for Tutor B's course | Tutor B with Tutor A's course id → 403; Tutor A with Tutor B's → 403 | PASS |
| Unauthorised subject | Tutor A with Chemistry (B's) → 403; Tutor B with Maths → 403 | PASS |
| Modified course id | unknown UUID → 403; own course paired with another of their subjects → 403; non-UUID → 400 | PASS |
| Provider never called on a denied request | provider call count is 0 after all denied cases | PASS |
| API keys never returned | status body has exactly `available, provider, simulated`; failing real adapter (stub key `sk-live-looking-secret…`) → response body does not contain the key; adapter errors never include the key (unit) | PASS |
| Generation cannot change approval/publication | course/version status, review count and `updatedAt` identical before and after; request with `status: PUBLISHED` or `versionStatus: APPROVED` → 400; kinds `approve`/`publish` → 400; routes `/approve`, `/publish`, `/save` under course-ai → 404 | PASS |
| Tutor cannot approve their own course | `POST /content/:version/approve` as tutor → 403/404; version stays `DRAFT` | PASS |
| Invalid provider output cannot corrupt content | garbage, truncated, wrong-shape and out-of-range outputs → 502; course snapshot unchanged; markup stripped from valid output | PASS |
| Oversized / invalid input | syllabus 4,001 chars → 400; invalid student level → 400 | PASS |

## Additional controls

- **Prompt injection:** tutor text is fenced, stripped, and cannot close the fence (unit-tested). Not tested against a real model, so resistance to injection by a live model is unverified.
- **Privacy:** prompts carry only tutor-entered course data and catalogue names. A test checks that the tutor's id, email and token, and a student's email, are absent from what the provider receives.
- **Logging:** application log and audit rows carry kind, provider, outcome, duration and subject id only.
- **Throttling:** 12 generation requests/minute/route (the test harness replaces the throttler store, so the limit itself was not exercised in these runs).
- **Production guard:** the simulated provider throws in production.

## Findings

No vulnerabilities found. Two things to know:

1. **Acceptance is not audited.** Generation is recorded; accepting a draft happens in the browser and is recorded only by the existing save and audit trail. Adding an "accepted" record would need a new endpoint.
2. **Rate limit untested.** See above.
