# EDU-TUTOR-VERIFY-001 — Implementation

Status: **implemented locally; uncommitted, nothing staged, not deployed.** No migration, no new table, no new status value, no index, no environment change.
Audit and the list of dependencies that do not exist: `docs/EDU-TUTOR-VERIFY-001-AUDIT.md`.

## 1. What a tutor now sees on `/tutor/profile`

A **Verification** card directly under the profile header. The API decides every fact in it.

| API status | Heading | What else is shown | Actions |
|---|---|---|---|
| `DRAFT` | Not submitted for verification | The purpose of verification; checklist **Required** (✓ done / ○ missing, with "Add it" links) and **Recommended (not required)**; why a requirement cannot be completed here, where that is so | **Complete Profile** (to `/tutor/profile/edit`); **Submit for Verification** only when the API says `canSubmit`, after ticking the declaration. Otherwise "You can submit once the required items above are done (N left)" |
| `SUBMITTED` | Verification pending | Submission date and time; "waiting for a platform reviewer" | none; no submit button |
| `UNDER_REVIEW` | Under review | Submission date | none. *No code path sets this status today (audit D3); it is displayed correctly if it is set* |
| `ADDITIONAL_INFORMATION_REQUIRED` | Changes required | **The reviewer's message** and its date; still-unmet required items marked "Needs attention" | Complete Profile; **Resubmit for Verification** once the checklist is complete |
| `APPROVED` | Verified | "Verified on" date | none |
| `REJECTED` | Not approved | The reviewer's reason (or, if none was left, a sentence saying so) | Complete Profile; Resubmit for Verification once complete (existing behaviour; audit D6) |
| `SUSPENDED` | Suspended | Contact the platform team | none |

Other behaviour: loading and error states with "Try again"; the status is read **once per visit** (`refetchOnMount: 'always'` so a reviewer's decision is seen on the next visit) and never polled; one request in flight at a time (the button is disabled while the request is pending, and the API ignores a repeat); success is shown only after the API answered and the status was refetched; keyboard-operable, `role="status"` on the status banner, `role="alert"` on a failed submission, tap targets ≥ 44 px, no sideways scrolling at 390 px.

**What the tutor cannot do here, and the page says so rather than faking it:** add a verification document (audit D1/D2) and change the profile photograph (existing). The document requirement therefore stays "missing" in the portal until a storage-backed upload exists.

## 2. API

All routes are existing ones. `POST /tutors/me/submit` and `GET /tutors/me/verification-status` keep their paths and their old fields.

### `GET /api/v1/tutors/me/verification-status` (extended, backward compatible)

```json
{ "tutorId": "…", "onboardingStatus": "COMPLETED", "verificationStatus": "ADDITIONAL_INFORMATION_REQUIRED",
  "profileCompletionPercentage": 90, "submittedAt": "…", "verifiedAt": null,
  "additionalInformationRequested": "Please upload your teaching licence.",
  "feedback": { "decision": "ADDITIONAL_INFORMATION_REQUIRED", "message": "…", "decidedAt": "…" },
  "requirements": { "mandatory": [ { "code": "qualifications", "met": true }, … ], "optional": [ { "code": "profile_photo", "met": false }, … ] },
  "canSubmit": true }
```
* ~0.8 KB. Two database statements (the profile with its section counts in one query, then the latest decision), no row lists, no write.
* `feedback` is present only while the latest decision is still the current status (so an old message disappears after a resubmission or an approval). It carries the **tutor-facing** message only; the reviewers' `reviewNotes` are never sent.
* `requirements` come from the same function as the submission check; `canSubmit` is `true` only from `DRAFT`, `ADDITIONAL_INFORMATION_REQUIRED` or `REJECTED` and only with every required item met.

### `POST /api/v1/tutors/me/submit` (hardened)

| Situation | Result |
|---|---|
| declaration not accepted | 400 |
| suspended | 403 |
| already `SUBMITTED` / `UNDER_REVIEW` (a second click, a retried request, a lost response) | **201**, `alreadySubmitted: true`, same `submittedAt`; nothing is written |
| `APPROVED` | 409 "already verified"; nothing is written |
| a required item missing | 400 naming the codes; nothing is written |
| otherwise | one conditional `UPDATE … WHERE verification_status IN ('DRAFT','ADDITIONAL_INFORMATION_REQUIRED','REJECTED')`; 201 `alreadySubmitted: false` |
| lost a race with another submission | the loser re-reads, sees `SUBMITTED`, and answers as a duplicate; any other state → 409 |

Completeness is recomputed on the server from stored data on every call; nothing the browser sends decides it. Cost: first submission 3 statements, duplicate 1 statement.

### Documents (hardened)
* `storageReference` must be `private/tutors/<own tutor profile id>/<file name>` (letters, digits, `.`, `_`, `-`; no `..`, no sub-folders, no URLs). Another tutor's folder, a path that climbs out, a public URL: 400.
* Type must be PDF/JPEG/PNG/WebP and size 1 byte – 10 MB (existing DTO rules, unchanged).
* The same reference sent again returns the document already recorded; at most 20 documents per tutor.
* A tutor cannot set a review state or reviewer: the DTO whitelist rejects `verificationStatus`, `reviewedBy`, etc. (400). New documents are always `PENDING`.
* The tutor-facing list and create response no longer include `storageReference` or `reviewedBy`.

### Admin side (what changed)
* `reject` now stores `additionalInformationRequested` as the **tutor-facing reason** (still optional); `reviewNotes` stay the reviewers' own.
* `request-information` and `suspend` refuse a reviewer acting on their own application (403), as `approve`/`reject` already did.
* Nothing else: guards, roles and the decision endpoints are unchanged.

## 3. Files changed (all uncommitted)

Modified
* `services/api/src/modules/tutors/tutors.service.ts` — submit (state-aware, idempotent), status payload, requirements, document ownership/projection/cap, admin self-review checks, reject message
* `services/api/src/modules/tutors/tutors.repository.ts` — `getVerificationSnapshot`, `findLatestVerificationReview`, `transitionVerification`
* `services/api/src/modules/tutors/interfaces/tutors.interfaces.ts` — the new repository methods, `TutorSectionCounts`, `MAX_TUTOR_DOCUMENTS`, submittable/pending status sets
* `services/api/src/modules/tutors/dto/tutors.dto.ts` — the documented example for `storageReference`
* `services/api/src/modules/tutors/tests/in-memory-tutors.repository.ts` — the same three methods
* `services/api/src/modules/tutors/tests/tutors.service.spec.ts`, `tutors.integration.spec.ts` — the document reference now names the tutor's own folder
* `apps/web/src/app/tutor/profile/page.tsx` — renders the card
* `apps/web/src/hooks/tutorAccount.ts` — `useTutorVerification`, `useSubmitVerification`
* `apps/web/src/lib/tutor.ts` — the label map used the wrong key (`INFORMATION_REQUESTED`) for the API's `ADDITIONAL_INFORMATION_REQUIRED`
* `apps/web/e2e/mocked.spec.ts`, `apps/web/e2e/tutor-account.spec.ts` — their in-memory API now answers the new status request (otherwise the profile page showed an error card inside those tests)

Created
* `apps/web/src/components/tutor/verification.tsx`, `apps/web/src/lib/tutorVerification.ts`
* `apps/web/tests/tutorVerification.test.ts` (Vitest, pure rules)
* `apps/web/e2e/tutor-verification.spec.ts` (14 mocked-API tests), `apps/web/e2e/tutor-verification-real.spec.ts` (5 real-backend tests; skipped unless `E2E_REAL_API=1` and `E2E_VERIFY_SEED`)
* `services/api/src/modules/tutors/tests/tutor-verification.db.spec.ts` (22 real-database tests; skipped without `TEST_DATABASE_URL`)
* `docs/EDU-TUTOR-VERIFY-001-{AUDIT,IMPLEMENTATION,SECURITY,TEST-REPORT}.md`, `docs/evidence/EDU-TUTOR-VERIFY-001/`

Untouched and not mine: `SMTP-CONFIG-TEMPLATE.txt`. The admin portal, the public web, the mobile apps, the schema and `infra/database/migrations` were not modified.

## 4. Performance and memory (local; not production)

| Check | Result |
|---|---|
| Status requests per profile visit | **1** (14-test mocked file asserts one request in 3 s and no polling; 40-cycle run: 2 requests per cycle for 2 visits per cycle) |
| `GET verification-status` | 796 B; p50 17 ms, p95 35 ms, max 44 ms (40 requests after 3 warm-ups, loopback); 2 statements |
| Full profile bundle the page already loads, for comparison | 2,477 B; p50 25 ms, p95 34 ms |
| Duplicate `POST submit` | 235 B; p50 20 ms, p95 35 ms; 1 statement |
| First submission / status / duplicate, measured statements with 12 documents on file | 3 / 2 / 1 |
| 40 navigation cycles dashboard → profile → edit → profile → dashboard, forced GC | DOM nodes 552 constant, listeners 397 constant, heap 7.67 → 8.26 MB between the 10th and 40th cycle (decelerating), 5.4 requests/cycle, slowest cycle 1.28 s |
| Documents per tutor | bounded at 20 |
| Unmounted updates, listeners, timers | the card keeps no timers or listeners; success is not written to component state after the card is replaced |

The 5.5 s production cost model used in earlier sprints (≈ 0.75 s per sequential statement across `iad1` ↔ Tokyo) applies: the status is 2 statements (≈ 1.5 s modeled), plus 1 for the profile bundle that the page loads in parallel. **Production timings are NOT TESTED** (no production credentials; no accounts created on the live database).

## 5. Decisions needing an owner

1. **Resubmission after rejection** — allowed (it always was); no cooling-off or attempt limit exists. Business decision needed.
2. **Admin decisions on a never-submitted profile** — still permitted (audit G5, decision 7). Needs a decision, and its dependent test setup updated at the same time.
3. **Document upload and document review** — need a real storage backend, an upload endpoint for tutors, a download endpoint for reviewers and a per-document review action (audit D1–D3). Until then no tutor can complete the mandatory document from the web portal.
4. **The admin screen** needs a notes box and a "Request changes" action before reviewers can send corrections from the UI (audit D4).
