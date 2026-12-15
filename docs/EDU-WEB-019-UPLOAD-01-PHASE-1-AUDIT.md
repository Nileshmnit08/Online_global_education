# EDU-WEB-019-UPLOAD-01 Phase 1: Diagnostic Audit

**Date:** 13 December 2026. **Result:** probe complete. No code was changed during this phase.

Tests ran against the built API and a throwaway local PostgreSQL. The live database and hosting configuration were not touched.

## Findings

| # | Finding | Severity | Classification |
|---|---|---|---|
| F1 | Every valid assignment upload fails with a server error: the database rejects the status `ACTIVE` | High (feature broken) | CONFIRMED |
| F2 | No storage exists: upload and download links point to a placeholder host | High (feature broken) | CONFIRMED |
| F3 | A student can get a download link for another student's file | Critical | CONFIRMED |
| F4 | A student can attach another student's file to their own submission | Critical | CONFIRMED |
| F5 | Upload completion is accepted with no file, and the browser can declare it virus-free | High | CONFIRMED |
| F6 | Any signed-in user can get a download link for any unattached file, including staff files | Critical | CONFIRMED |
| F7 | Files can be requested without signing in | | NOT REPRODUCED |
| F8 | A browser can supply another student's ID | | NOT REPRODUCED |
| F9 | Link-signing secret has a built-in default value | Medium | CONFIRMED (code only) |
| F10 | Expired links are refused | | NOT TESTED (nothing serves the links) |
| F11 | The tutor resource upload completion also trusts the browser | Medium | NOT TESTED (code only) |

**Practical exposure today is probably small.** F3, F4 and F6 require knowing a file's random ID, and because of F1 the application cannot create student file records. Production data was not inspected. All three become serious the moment uploads work.

## Probe results

In this section "A" is the file's owner and "B" is the other student.

**Test A: database status**

- Valid PDF and DOCX requests from an enrolled, targeted student: **500**, no row created.
- Status written by the code: `ACTIVE`.
- Database constraint `learning_resources_resource_status_check` allows only `DRAFT`, `READY`, `ARCHIVED`.
- Server log: PostgreSQL error `23514`, "violates check constraint", for `answer.pdf` and `a.docx`.
- Prisma has no enum here: `status` is a string with `@default("ACTIVE")`, which also contradicts the constraint.

**Test B: storage availability**

- Upload host: `storage.private.edu-platform.internal`. DNS: `ENOTFOUND`.
- Uploading a real file to the issued link: `ENOTFOUND`. No object can be stored.

**Test C: cross-student access**

A could not upload (F1), so A's file record was inserted into the throwaway database.

| Request | Response |
|---|---|
| A attaches A's file | 201 |
| B requests A's file | **200 with a signed download link** |
| B attaches A's file to B's submission | **201, file attached** |
| B requests A's file when it is not attached to anything | **200** |
| B requests an unattached staff file | **200** |
| Anonymous request | 401 |
| B lists all resources | 403 |
| Unknown file ID, download or attach | 404 |

**Test D: upload verification**

Completion request for a record with no stored file, sending `scanStatus: CLEAN`: **201, marked CLEAN**.

**Other observations**

| Check | Response |
|---|---|
| Upload start, anonymous | 401 |
| Executable file type | 400 |
| Oversized file | 400 |
| `studentId` sent by the browser | 400 |
| Written answer saved, then submitted | 201, 201 |

## How the upload works today

**Frontend.** `components/assignment/SubmissionForm.tsx` uses `FileUpload.tsx` (progress, cancel, remove, failure message), which calls `lib/upload.ts`:

1. `POST /api/v1/assignment-uploads/initiate` with `title`, `fileName`, `mimeType`, `fileSizeBytes`, `resourceType`
2. `PUT` of the file to the returned `uploadUrl` with `requiredHeaders`
3. `POST /api/v1/assignment-uploads/complete` with `resourceId`

The page reports failure honestly; it does not show false success.

**Backend.** `assignments.service.ts`, `initiateAssignmentUpload`: validates type and size, signs a link, then writes a `learning_resources` row (the failing step). It takes no assignment ID, so assignment access is not checked when an upload starts.

## Download and attachment endpoints

| Operation | Endpoint | Authorization found |
|---|---|---|
| Download | `GET /resources/:resourceId` | Signed in; institution match; `ADMIN_ONLY` and `TUTOR_ONLY` levels. Files marked `ENROLLED` (all student uploads) have **no further check** |
| Attach, new draft | `POST /assignments/:id/submissions` | Assignment targeting checked; **file ownership not checked** |
| Attach, edit draft | `PATCH /assignments/submissions/:id` | Own submission checked; **file ownership not checked** |
| Attach, resubmit | `POST /assignments/submissions/:id/resubmit` | Own submission checked; **file ownership not checked** |
| Complete upload | `POST /assignment-uploads/complete` | Own record checked; **file never verified** |
| Lesson media | `GET /learning/...` | Separate path with its own enrolment check; not part of these findings |

## Existing storage infrastructure

| Item | Found |
|---|---|
| Storage client or SDK in the API | None (no Supabase, S3 or upload library) |
| `PRIVATE_STORAGE_BASE_URL`, `STORAGE_SIGNING_SECRET`, `SUPABASE_*` in local `.env` or `.env.example` | Not set |
| Buckets or storage policies in migrations | None |
| Database host | Supabase |
| Supabase dashboard (buckets, policies) and production hosting variables | **Not inspected**: no access used |

Earlier reports (EDU-WEB-003, EDU-WEB-004) recorded that no object storage was connected.

## Gate

The probe is complete. Phase 2 contains F3, F4, F5 and F6.
