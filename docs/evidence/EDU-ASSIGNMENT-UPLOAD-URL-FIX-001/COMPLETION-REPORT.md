# EDU-ASSIGNMENT-UPLOAD-URL-FIX-001 — Completion Report

**Date:** 2026-12-22 · **Branch:** `main` · **Starting commit:** `2891a82` · **Status:** implemented and verified **locally**, uncommitted. **Not deployed. No migration. Supabase not configured or contacted.**
**Standards:** EDU-ENGINEERING-STANDARD-001 and QA-002 read. Lint remains **BLOCKED** (no ESLint config, G-1).

**Verdict:** the upload lifecycle works end to end against a real browser, the real API, a real PostgreSQL schema and a **local stand-in for Supabase Storage**. It has **not** been run against a real Supabase project; that needs the owner to supply the two environment variables and create the bucket (§ Owner steps).

## 1. Root cause (three layers)
| # | Defect | Where |
|---|---|---|
| 1 | With `PRIVATE_STORAGE_BASE_URL` unset (always, in production) the API returned a **relative** address `/api/v1/resources/upload/transfer?...`. The student upload code accepts only `http(s)://` addresses, so it threw "The server did not provide an upload address." | `private-object-storage.adapter.ts` ⇄ `apps/web/src/lib/upload.ts` |
| 2 | That address pointed at a **tutor/admin-only** endpoint that buffers up to 2 GB in memory and writes to local disk (not persistent on Vercel). | `learning-content.controller.ts` `resources/upload/transfer` |
| 3 | `completeAssignmentUpload` **always** threw 409 "storage is not available yet", so no upload could ever be registered. | `assignments.service.ts` |

Also found and fixed: the course tutor could read files attached to a student's **unsubmitted draft** (grants query ignored submission status).
Noted, not changed (tutor flow, out of scope): `completeResourceUpload` marks tutor materials CLEAN even when storage holds no file.

## 2. Contract before / after (existing endpoints and tables; no new tables)
`POST /assignment-uploads/initiate` — **STUDENT only**, body now requires `assignmentId` (unknown fields rejected).
- Before: `{ resource, upload:{ uploadUrl:"/api/v1/resources/upload/transfer?…", requiredHeaders:{Content-Type,x-amz-acl}, … } }`
- After: `{ resource:{status:DRAFT, scanStatus:PENDING, …}, upload:{ uploadSessionId, uploadUrl:"https://<project>.supabase.co/storage/v1/object/upload/sign/student-assignment-submissions/submissions/<assignment>/<student>/<session>-<name>?token=…", method:"PUT", requiredHeaders:{Content-Type}, expiresAt } }`
`POST /assignment-uploads/complete` — idempotent; verifies in storage before registering (below). `GET /resources/:id` and `/download` return/redirect to a 5-minute signed Supabase address for `submissions/…` keys; authorisation unchanged (owner, or the assigned tutor once the work is handed in). Tutor `resources/upload/initiate|transfer` contract is untouched (tested).

## 3. Security design
- Signed upload address issued only after: signed-in STUDENT, assignment published and targeting that student, window open, deadline/late rule, attempt available; type/extension/size validated (PDF, Word, JPG, PNG; 50 MB, images 15 MB; blocked extensions; no path characters).
- Object key `submissions/{assignmentId}/{studentId}/{session}-{name}` records ownership; completion re-checks owner, key prefix and the current assignment rules.
- Completion verifies via one ranged read (16 bytes): object exists, **size equals declared**, **stored content type equals declared and is allowed**, **first bytes match the file signature**. Failures delete the object and mark the resource FAILED; an expired upload (15 min + 2 min grace) is rejected and its object removed; replays return the same result (one audit entry).
- Storage not configured ⇒ 503; **no local-disk fallback**. Service-role key is server-only (never in any response; test asserts). Signed URLs/tokens are never logged (only operation name and HTTP status). A storage reply pointing at another host is refused. The browser never supplies a URL.
- Private bucket, no public URLs, no RLS policies needed (all access is service-role + signed URLs).

## 4. Configuration (Owner steps — not done by me)
API environment (Vercel project for `services/api`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (secret), optional `SUBMISSION_STORAGE_BUCKET` (default `student-assignment-submissions`). Documented in `.env.example`. Then run once: `npm run build && npm run storage:ensure-bucket` (creates a **private** bucket, 50 MB limit, allowed MIME types pdf/doc/docx/jpeg/png). Schedule `npm run storage:cleanup-uploads` (removes uploads pending/failed >24 h and unattached; never touches attached files) — scheduling is **not** set up.
Migration impact: **none** (reuses `learning_resources` and `assignment_submission_files`).

## 5. Results
| Check | Status | Evidence |
|---|---|---|
| Real browser → real web + API + PostgreSQL → direct PUT to storage (CORS preflight) → verified completion → submit → tutor downloads **identical bytes**; DB row: `CLEAN/READY`, size 40514, submission `RESUBMITTED` | **PASS** | `e2e/assignment-upload-real.spec.ts`, screenshots `01-uploaded.png`, `02-review.png`, `03-submitted.png` |
| API lifecycle + security over real HTTP, real schema, stand-in storage (33 tests: valid PDF; unsupported type; exe/js/path/oversize/zero/video; missing/mismatched size, type, content; unknown fields; no token; tutor role; other/outsider student; draft assignment; deadline, late-allowed, attempts; replay; complete-before-upload then retry; reused and expired address; storage failure; not configured; window expiry; tutor access only after hand-in; other tutor refused; stand-in refuses anonymous; tutor material contract; clean-up) | **PASS 33/33** | `assignment-upload.db.spec.ts` |
| Storage service unit tests (private bucket creation, 503 unconfigured, ranged read 5 MB object reads 16 bytes, signed download, idempotent delete, foreign host refused) | **PASS 7/7** | `supabase-object-storage.spec.ts` |
| Web response validation (16 cases) | **PASS** | `tests/upload.test.ts` |
| Mocked browser states (missing/relative/malformed address, wrong method/headers, API 503, storage 403 + retry, network reset, 409 then ok, verification refused, double-click retry, navigate-away cancel, request body, no token to storage) + existing assignment block | **PASS 31/31** | `mocked.spec.ts` "assignments and submissions" |
| API typecheck / web typecheck / web Vitest 632 pass, 2 skipped / web build | **PASS** | exit 0 |
| Affected API suites with real DB (assignments, learning-content, students) | **PASS** except `catalogue-listing.db.spec.ts`, which fails only on the reused scratch DB ("administrator already exists") and **passes on a fresh DB** | |
| Older tests updated to the new contract (not weakened): `file-security`, `assignments.integration`, `academic-integrity D11`, one `mocked.spec` message assertion | updated | the old "no storage ⇒ 409" and "403 for other student" became 503 / 404 |
| Against a **real Supabase project / bucket** | **NOT TESTED** (no project access supplied; the stand-in mirrors the REST calls I rely on, which must still be confirmed once) |
| Malware scanning | **NOT IMPLEMENTED** — no approved provider exists. "CLEAN" now means *verified in storage (exists, size, type, content signature)*, not virus-scanned. Control required before treating files as safe to open on tutor machines |
| Lint | **BLOCKED** |

## 6. Performance / resources
No file passes through NestJS (0 bytes buffered; the old path buffered up to 2 GB). Browser streams the `File` via XHR (not read into memory); one initiate, one PUT, one complete per file (up to 2 extra completes only on 409/5xx); retry double-click produced one upload (tested); the abort listener on the PUT is removed on finish; navigating away aborts in-flight PUT/API calls; PUT timeout 10 min. Latency/memory under load: NOT MEASURED.

## 7. Known limitations / open items
1. Supabase signed upload URLs live 2 hours and cannot be shortened; the 15-minute window is enforced at completion (late objects are deleted), and each address is single-use (no overwrite).
2. No limit on the number of *pending* uploads per student; clean-up handles leftovers.
3. Clean-up and bucket creation are commands, not scheduled jobs.
4. Tutor `completeResourceUpload` trust issue (above) and old local-disk transfer endpoint remain for tutor materials.
5. Pre-existing: ~70 mocked Playwright failures from the earlier error-UX sprint (see EDU-STUDENT-VERIFICATION-001) are unrelated and unchanged.
6. Nothing committed, pushed or deployed. The new web build proxies to whichever API is deployed; the API change must be deployed together with the env vars or student uploads return 503 ("not available right now").
