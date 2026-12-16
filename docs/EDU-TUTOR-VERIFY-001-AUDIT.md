# EDU-TUTOR-VERIFY-001 — Audit (before any code was changed)

Route: `/tutor/profile` (and `/tutor/profile/edit`). Audited at HEAD `a3aa5e6`, working tree clean apart from the untracked `SMTP-CONFIG-TEMPLATE.txt` (not mine, not touched).

## 1. Headline

**Most of the workflow already existed in the API (EDU-025); the web profile page simply never used it.** The profile page showed the status as a read-only label ("Not submitted for verification") and had no
submit action, no checklist of requirements, and no way to see a reviewer's message. Nothing new needed to be created in the database. The work is therefore: (a) a web verification card, (b) closing
correctness and security gaps in the existing submit/status/document code, and (c) tests. No migration, no new table, no new status value.

## 2. What exists (reused, not duplicated)

| Area | Where | What it does today |
|---|---|---|
| Schema | `TutorProfile` (`verification_status`, `submitted_at`, `verified_at`, `onboarding_status`), `TutorVerificationReview` (reviewer, `review_status`, `review_notes`, `additional_information_requested`, `reviewed_at`), `TutorDocument` (`verification_status`, `reviewed_by`, `rejection_reason`), `TutorQualification.verification_status` | Everything the workflow needs: status, timestamps, review history, per-document review fields |
| Statuses | `TUTOR_VERIFICATION_STATUSES` | `DRAFT, SUBMITTED, UNDER_REVIEW, ADDITIONAL_INFORMATION_REQUIRED, APPROVED, REJECTED, SUSPENDED` |
| Tutor API | `TutorsController` `api/v1/tutors/me` (`@Roles('TUTOR','TEACHER')`) | `GET profile` (bundle + `completion{percentage, missingItems}`), `PUT profile`, qualifications/experience/expertise/languages CRUD, `POST/GET documents`, `POST submit`, `GET verification-status` |
| Admin API | `AdminTutorsController` `api/v1/admin/tutors` (`SUPER_ADMIN, PLATFORM_ADMIN, ACADEMIC_MANAGER`) | `GET applications`, `GET :id/review`, `POST :id/approve`, `reject`, `request-information`, `suspend`, `GET :id/verification-history`; tutor notification on each decision |
| Completeness rule | `TutorsService.computeCompletion` | Mandatory: display name **and** headline, a tutor category, ≥1 qualification, ≥1 subject expertise, ≥1 teaching language, ≥1 verification document. Experience adds to the percentage but is not required |
| Web | `components/tutor/profile.tsx`, `account/edit.tsx`, `lib/tutorAccount.ts` (`COMPLETION_LABEL`), `lib/tutor.ts` (`verificationLabel`) | Shows status and "Still missing" labels; edit forms for profile, qualifications, experience, languages, expertise |
| Admin web | `apps/admin-web/.../AdminTutorVerificationConsole.tsx`, mounted at `/admin/verification` through the `@admin` alias; read-only tutor oversight in `admin-academic/people.tsx` | Lists applications; **Approve / Reject / Suspend** buttons with a fixed note ("Action approve from Admin Console") |
| Tests | `tutors.service.spec.ts`, `tutors.integration.spec.ts` (in-memory), `tutor-account.db.spec.ts`, `tutor-expertise.db.spec.ts` (real DB) | Onboarding, self-approval refusal, hidden reviewer notes. No test of duplicate/concurrent submission, resubmission, or document ownership |

## 3. Gaps found (each verified in the code)

| # | Finding | Severity | Evidence |
|---|---|---|---|
| G1 | **No submit action or checklist on `/tutor/profile`.** `POST /tutors/me/submit` is called only by `apps/public-web` `TutorOnboardingPortal`; the web portal never calls it | The feature gap | grep of `apps/web` finds no `tutors/me/submit` |
| G2 | **Submission is not guarded by state.** `submitApplication` ran for any status: an **APPROVED tutor could resubmit and drop back to SUBMITTED** (while keeping `verifiedAt`), a pending one could overwrite `submittedAt` | High (integrity) | `submitApplication` had no status check and called `upsertProfile` |
| G3 | **Not idempotent / race-prone.** Two simultaneous submissions both wrote; the later `submittedAt` won | Medium | read-then-write, no conditional update |
| G4 | **A tutor never sees why they were sent back or rejected as a structured result.** `verification-status` returned only the latest `additionalInformationRequested`, with no decision, date, or rejection reason; `rejectTutor` stored `additional_information_requested = null`, so a rejection could carry no tutor-visible reason at all | High (feature) | `rejectTutor`, `getVerificationStatus` |
| G5 | **An administrator can approve, reject or send back a profile that was never submitted** (a `DRAFT`), which skips the completeness rule. **Not changed in this sprint** (see decision 7): `tutor-expertise.db.spec.ts` and other setup code rely on approving straight from `DRAFT`, and refusing it is a business-rule change in the admin workflow that needs a decision | Medium (integrity) — open | `approveTutor`, `rejectTutor`, `requestAdditionalInformation` have no status check |
| G6 | **Self-review gaps for admins who are also tutors:** `approve` and `reject` refuse their own application; `request-information` and `suspend` did not | Low | no `userId === reviewerUserId` check in those two |
| G7 | **Document references were unchecked:** `POST /tutors/me/documents` accepted any non-HTTP string as `storageReference`, so a tutor could register **another tutor's private file path** (or `..` segments) as their own document; no cap on the number of documents; repeated sends created duplicates | High (security) | `uploadDocument` only rejected `http(s)://` and `/public/` |
| G8 | **Tutor-facing document list leaked internals:** `GET documents` returned `storageReference` and `reviewedBy` | Medium | `listDocuments` returned raw rows |
| G9 | **Wrong status key in the shared label map:** `lib/tutor.ts` had `INFORMATION_REQUESTED`, but the API's value is `ADDITIONAL_INFORMATION_REQUIRED`, so the dashboard showed the raw-cased fallback | Low | `VERIFICATION` map vs `TUTOR_VERIFICATION_STATUSES` |
| G10 | **The completion write-on-read:** `GET profile` writes `profileCompletionPercentage` when it differs. Left as is (existing behaviour, outside this sprint); the new status endpoint computes without writing | Note | `getFullTutorProfile` |

## 4. Dependencies that do not exist (documented, not simulated)

| # | Missing | Consequence for this sprint |
|---|---|---|
| D1 | **There is no file storage backend for tutor verification documents.** The only "private storage" in the repo is `PrivateObjectStorageAdapter`, which signs URLs for `https://storage.private.edu-platform.internal` (a placeholder host unless `PRIVATE_STORAGE_BASE_URL` is set) and is wired to learning resources and assignment files, not to tutors. `POST /tutors/me/documents` records a reference to a file that something else must have stored; nothing in this repo stores it. No web upload UI for tutor documents exists | A tutor **cannot add the one mandatory document from the web portal**. The card shows the requirement, says plainly that adding a document is not available here yet, and does not offer a fake upload. Documents can be registered through the API (the same call the mobile or public-web onboarding would use) |
| D2 | **No content validation of uploaded files** ("type, size and content where supported"): size and MIME type are validated by the API from what the client declares; there is no byte inspection, no malware scan for tutor documents, and no admin endpoint that returns a signed download URL for a tutor document | Declared type and size are validated (and now ownership); content checks cannot exist until D1 does |
| D3 | **No admin endpoint to review one document** (set `TutorDocument.verification_status`, `rejection_reason`) or to move an application to `UNDER_REVIEW` | `UNDER_REVIEW` is displayed correctly if it is ever set, but **no code path sets it today**. Document-level review fields are never written by anything |
| D4 | **The admin screen is minimal:** it lists applications and offers Approve / Reject / Suspend with a **fixed note** and no message box; it has no "Request changes" button, no application detail view, no document viewer and no history. It also reads the API without the web app's shared client | An administrator can approve or reject from the screen, but **cannot send the tutor a correction message or a rejection reason from the UI**. They can only do so through the admin API. I did not rewrite the admin portal (unrelated module); it is listed as the follow-up sprint |
| D5 | **No structured "which field needs correction":** the reviewer's message is free text | The card shows the message and highlights the tutor's still-unmet mandatory requirements; it cannot highlight a field the reviewer picked |
| D6 | **No business rule for resubmission after rejection** exists in the repository | The API already allowed a submit from any state, so a rejected tutor could resubmit; this is kept (and made explicit and safe). **Needs a business decision** (cooling-off period, attempt limits) |
| D7 | `listApplications` (admin) is unbounded and unpaged | Out of scope; noted |

## 5. Decisions

1. **No migration, no new table, no new status.** Everything reuses `TutorProfile`, `TutorVerificationReview` and `TutorDocument`.
2. **One status endpoint serves the card.** `GET /tutors/me/verification-status` is extended (backward compatible: the old fields are unchanged) with `feedback`, `requirements` and `canSubmit`, computed by the same function that decides whether a submission is accepted. The page does not need the full profile bundle for this card.
3. **The reviewers' own notes stay private.** `reviewNotes` is never sent to a tutor. The tutor-visible message is the existing `additionalInformationRequested` column, now also accepted on `reject` so that a rejection can carry a reason. No new column was needed.
4. **Optional items stay optional.** Experience, biography and photograph are shown as "Recommended (not required)". The mandatory set is exactly the one the platform already enforced.
5. **Submission is a conditional database update,** so the first of any number of simultaneous submissions wins and the others are answered as duplicates with the same timestamp.
6. **Resubmission** is allowed from `DRAFT`, `ADDITIONAL_INFORMATION_REQUIRED` and `REJECTED` (the existing behaviour, made explicit); it is a no-op while `SUBMITTED`/`UNDER_REVIEW`, refused (409) when `APPROVED`, and refused (403) when `SUSPENDED`.
7. **Admin decisions on a never-submitted profile are left as they are.** I first made them refuse a `DRAFT` (409), and the existing real-database suite `tutor-expertise.db.spec.ts` (which approves a tutor straight after onboarding) failed. Tightening the admin workflow is not needed for the tutor-side feature and would change other modules' setup, so I reverted it and list it as an open decision (finding G5). What changed on the admin side is only: `request-information` and `suspend` now refuse the reviewer acting on their own application (as `approve` and `reject` already did), and `reject` can carry the tutor-facing message.
8. **Document references must name a file in the tutor's own folder** `private/tutors/<tutorProfileId>/<file>`, with an allowed name, at most 20 per tutor, and a repeat of the same reference returns the document already recorded. This changes the accepted format of `storageReference` for the one existing endpoint (two existing tests were updated); no web or mobile code calls it.
