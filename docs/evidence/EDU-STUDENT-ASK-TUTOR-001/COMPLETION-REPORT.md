# EDU-STUDENT-ASK-TUTOR-001 — Completion report

Status: implemented locally. **Not committed, not pushed, not deployed.** Migration 0039 was applied to throwaway local databases only.

## Decisions taken from the owner
1. Voice uses the browser's built-in speech recognition. No server audio, no credentials.
2. Migration 0039 approved (additive).
3. Tutor authorization tightened, including the existing tutor-enquiry creation.
4. Attachments use a private Supabase bucket.
5. `docs/EDU-CODEBASE-001/12-STUDENT-PORTAL-ARCHITECTURE.md` updated (section 3); no second guide.

## Audit and what was reused
Reused: the tutor enquiry/conversation/message/attachment tables (migration 0022), `NotificationsService` (idempotency keys, preferences), `audit_logs`, the Supabase storage adapter from the upload sprint, `tutorCourseIds`, and the `findAssignedTutors` relationship rule. New tables: none. Voice provider: **none on the server** (browser feature), nothing was simulated.

## Files changed
API (`services/api`): `prisma/schema.prisma`; `src/modules/tutors/communication/ask-tutor/` (`student-tutor-access.ts`, `ask-tutor.dto.ts`, `query-object-storage.ts`, `ask-tutor.service.ts`, `ask-tutor.controller.ts`); `tutors/tutors.module.ts`; `communication/tutor-communication.service.ts` (tightened); tests `ask-tutor.db.spec.ts` (new), `tutor-communication.service.spec.ts`, `tutor-communication.integration.spec.ts` (updated, not weakened); `.env.example`.
Database: `infra/database/migrations/0039_student_ask_tutor_context.sql`.
Web (`apps/web`): `lib/askTutor.ts`, `hooks/useDictation.ts`, `components/ask-tutor/thread.tsx`, `components/ask-tutor/question-screens.tsx`, `components/student/ask-tutor/AskTutorDialog.tsx`, pages `app/student/questions/**` and `app/tutor/queries/**`, `lib/nav.ts`, `components/course/LessonPlayer.tsx`, i18n (en, hi, es, fr, de), `tests/askTutor.test.ts`, `e2e/mocked.spec.ts`.
Docs: the architecture document, this report, 6 screenshots.

## Security controls
Role guards (STUDENT / TUTOR) on every route; relationship re-checked on every ask, reply and read; institution check; question lists scoped to the caller; other users get 404 on attachments and conversations; attachment references must be inside the caller's own folder and verified for existence, size and file signature; storage paths never leave the server; rate limits per route plus 50 questions a day; input length validation; audit record per write; notifications deduplicated.

## Test results (scope-based)
| Check | Result |
|---|---|
| API typecheck | PASS |
| `ask-tutor.db.spec.ts` on a throwaway PostgreSQL (12 tests: options, chapters, create/dedupe, refusals, isolation, status walk, notifications, replies, ended relationship, institution mismatch, attachments incl. forged references, unconfigured storage, daily limit) | PASS 12/12 |
| Existing `tutors/communication` specs | PASS 4/4 |
| `tutors/tests` | 2 FAIL in `tutor-verification.db.spec.ts` — pre-existing, unrelated, not baselined |
| Web typecheck | PASS |
| Web production build | PASS |
| Web Vitest (full) | PASS 649, 2 skipped |
| Playwright, 11 "ask my tutor" tests (lazy loading, authorized lists, typed send once with double click, failure keeps text and retry, voice edit + confirm + mic released, blocked microphone, unsupported browser, no tutor, history, tutor reply/resolve, widths 360/768/1280 and keyboard) | PASS (11 + 1 evidence test gated by `E2E_EVIDENCE`) |
| Playwright "role navigation / route protection / responsive layout" | 7 FAIL, 22 pass. The failures look for a nav named "Admin navigation", which the app labels "Admin Main", so they were broken before this work. Not baselined. 4 older tutor-portal tests also fail, as before. |
| Lint | BLOCKED (no ESLint config) |
| Real Supabase Storage upload/download | NOT TESTED (a local stand-in was used) |
| Real browser speech recognition | NOT TESTED (a faked recogniser was used; real behaviour depends on browser and vendor) |
| HTTP-level guard and throttle behaviour | NOT TESTED (service level only) |
| Malware scanning | NOT IMPLEMENTED |
| Migration 0039 on the live database | NOT APPLIED |

A real defect found by the tests and fixed: a fast double click could send two requests before the button disabled; both send paths now use a synchronous guard (the server also deduplicates by `requestId`).

## Limitations
- Browser speech recognition works only in some browsers (not Firefox) and the browser vendor processes the audio. This matters for minors. A notice is shown; there is no parent-consent flow (owner decision).
- Stored language = the dictation language the student chose.
- Attachment "CLEAN" = verified, not scanned. Orphan uploads are not cleaned up automatically.
- Audio retention: this platform never receives or stores audio, so there is nothing to retain; documented in the architecture guide.

## Owner steps before this works live
1. Review and apply migration 0039 to the live database (not applied).
2. Create the private Supabase bucket `student-tutor-queries` (or set `QUERY_STORAGE_BUCKET`). The `storage:ensure-bucket` command only covers the assignment bucket. Until then text questions work and attachments are reported as unavailable.
3. Decide on parental consent for students under 18.
4. Commit, push and deploy when ready.
