# EDU-TUTOR-VERIFY-001 — Test Report

Environment: local only. Throwaway PostgreSQL 54329 (databases `verify001`, `jest012`), API on :3000, production build of the web on :3001, Edge via Playwright. Synthetic accounts only. **Production and the live Supabase database: NOT TESTED** (not touched). Evidence files are in `docs/evidence/EDU-TUTOR-VERIFY-001/`.

## 1. Results

| # | Check | Result |
|---|---|---|
| 1 | API `tsc --noEmit` | PASS |
| 2 | Web `tsc --noEmit` | PASS |
| 3 | Full API Jest, all suites, real DB, `--runInBand` (`api-jest-output.txt`) | **PASS — 110 suites, 685 tests** (previous baseline 109 / 663 + the 22 new) |
| 4 | New real-DB spec `tutor-verification.db.spec.ts` (`db-spec-results.json`) | PASS — 22 tests |
| 5 | Existing tutors module suites (16 suites, 80 tests, including the updated document-reference tests) | PASS |
| 6 | Mutation check, 6 deliberate breakages (`mutation-check.txt`) | PASS — all 6 caught, source restored identical each time |
| 7 | Web Vitest, full | PASS — 430 passed, 2 skipped (35 files + 1 skipped file; skips are the opt-in real-DB files) |
| 8 | Mocked browser spec `tutor-verification.spec.ts` | PASS — 14 / 14 |
| 9 | Real-backend browser spec `tutor-verification-real.spec.ts` (`e2e-real.json`) | PASS — 5 / 5, on two consecutive runs with fresh seeds |
| 10 | Regression: `tutor-account.spec.ts` + `mocked.spec.ts` | **FAIL, 7 tests — none caused by this change; see §3** |
| 11 | 40-cycle navigation memory profile (`memory-profile-40cycles.json`) | PASS (no growth in DOM nodes or listeners; see §4) |
| 12 | API latency, 40 runs (`api-latency.json`) | measured, local (see §4) |

## 2. Scenario coverage (§9 of the sprint)

| Scenario | Where | Result |
|---|---|---|
| New incomplete tutor: sees status, missing items, no submit button | DB spec; mocked; real | PASS |
| Completing items flips requirements and enables submit | DB spec (flipping requirements); real | PASS |
| Optional items (experience, bio, photo) never block | DB spec | PASS |
| Submit; duplicate click; retry; 8 concurrent submissions | DB spec; mocked; real (double-click = 1 POST) | PASS |
| Submit with a missing mandatory item (incl. a requirement removed after the page loaded) | DB spec | PASS (400, nothing written) |
| Pending view, button disabled/absent, date shown, after refresh | mocked; real | PASS |
| Editing while pending does not alter the status | DB spec | PASS |
| Changes required: message shown, internal notes hidden, resubmit | DB spec; mocked; real | PASS |
| Verified with date | DB spec; mocked; real | PASS |
| Rejected: reason shown, resubmit (existing rule, flagged) | DB spec; mocked; real | PASS |
| Suspended cannot submit | DB spec | PASS |
| Anonymous / student / parent | DB spec (API); real (redirects to `/login`, `/student/`) | PASS |
| Tutor A → Tutor B isolation | DB spec; real | PASS |
| Self-approval, self-review on all four admin actions | DB spec | PASS |
| Unauthorized admin roles other than the three allowed | — | NOT TESTED (unchanged guard) |
| Invalid, oversized, wrongly-typed, foreign-folder, traversal, duplicate documents; cap 20 | DB spec | PASS |
| Documents cannot be marked verified by the tutor; no storage path in responses | DB spec | PASS |
| Profile, qualification, experience and language editing | DB spec; `tutor-account` specs (see §3) | PASS (DB); browser see §3 |
| Photo upload, course creation, expertise approval | existing suites in the full Jest run (expertise approval: `tutor-expertise.db.spec.ts`) | PASS (API). Browser course-creation flow: one known failure, §3 |
| Admin console reviewing the application end to end in a browser | — | **NOT TESTED / not available**: the console cannot write a message or request changes (audit D4). Admin decisions were verified through the admin **API** only |
| Document upload from the web portal | — | **NOT AVAILABLE**: no storage backend (audit D1) |
| Request timeout path of the card | — | NOT TESTED |
| Production | — | NOT TESTED |

## 3. Browser regression — failures that remain

Run: `tutor-account.spec.ts` + `mocked.spec.ts`. Before the mock fixes: 259 passed / 13 failed; after adding the status mock to those two files the filtered re-run showed 7 failures.

| Failing test | Cause | Related to this change? |
|---|---|---|
| mocked: "courses: search, subject, status and sort" | existing | no (known earlier) |
| mocked: "profile shows real fields and offers no verification or role controls" | fails at line 1826: expects "Mathematics, Biology" but the page shows "Teaching subjects: Not provided" (re-run in isolation to confirm; none of its textbox/combobox assertions is reached). Not related to the card | no for the failing assertion. **Note:** the test's *title* says "no verification controls", which is no longer true now that the card exists; its title should be reworded when the test is repaired |
| mocked: "sidebar: Earnings is disabled…" | existing | no (known earlier) |
| tutor-account 451 / 457 / 463 | their original, known cause | no |
| mocked: "curriculum: edit sends only the changed fields…" | course builder | no, by inspection |

Previously failing and now **passing** after the mock additions: the three `tutor-account` tests that hit a strict-mode violation because the card showed an error.
Other failures in the first run (role-navigation ×4 expecting "… navigation" where the committed shell renders "… Main", "session expires on dashboard", "every tutor page fits 360px") are outside the 7 above in the filtered re-run list; they were **not re-run at the baseline commit**, so I describe them as "not caused by this change by inspection", not as proven pre-existing. Not run: `tutor-account-seeded`, `tutor-expertise-real` and the other real-API Playwright specs: **NOT TESTED**.

## 4. Performance and memory (local, measured; not production)
* verification-status: 796 B; p50 17.2 ms, p95 34.9 ms, max 43.8 ms. profile: 2,477 B; 24.5 / 34.4 / 37.3 ms. Duplicate submit: 235 B; 19.5 / 34.9 / 39.1 ms. (40 runs after 3 warm-ups, loopback, so network and region cost are **not** included.)
* Database statements (counting client, 12 documents on file): status 2, first submit 3, duplicate submit 1 — within the asserted budget of 3 / 4 / 2.
* 40 cycles dashboard → profile → edit → profile → dashboard: DOM nodes 552 constant, listeners 397 constant, heap 5.48 → 8.26 MB (+0.59 MB after the first checkpoint, slowing), slowest cycle 1,282 ms, 5.4 API requests per cycle, verification-status once per profile visit. Taken with an earlier, heavier status implementation (8 statements); the web code did not change afterwards, the API became cheaper.
* The 3-process rig is a single machine; the numbers show shape, not production latency.

## 5. Not done, by instruction or by absence
No migration, no schema change, no index, no environment change, no commit, no push, no deploy, nothing staged. `SMTP-CONFIG-TEMPLATE.txt` untouched.
