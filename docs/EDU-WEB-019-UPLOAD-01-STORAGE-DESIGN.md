# EDU-WEB-019-UPLOAD-01 Phase 3: Storage Design

**Date:** 13 December 2026. **Status: proposal awaiting approval.** Nothing described here has been created or configured.

## Recommendation

Use Supabase Storage with one private bucket, `assignment-submissions`. The API stays the only authority: it decides who may upload or download and issues short-lived links. The browser sends files straight to storage.

## Existing infrastructure

| Item | Found |
|---|---|
| Supabase project | The database is Supabase-hosted |
| Storage enabled, existing buckets and policies | **Unknown.** The dashboard was not accessed |
| Storage client in the API | None |
| Storage environment variables | None locally; production variables not inspected |
| Authentication | The API's own JWT sessions, not Supabase Auth |
| File metadata | `learning_resources`, linked by `assignment_submission_files` |
| Lesson media | Same placeholder adapter; nothing is hosted |

Because users do not sign in through Supabase Auth, storage row policies cannot identify them. All permission checks must happen in the API.

## Bucket and policies

| Setting | Value |
|---|---|
| Name | `assignment-submissions` |
| Public | No |
| File size limit | 50 MB |
| Allowed types | PDF, DOC, DOCX, CSV, PNG, JPEG, WEBP, and the audio types already accepted |
| Policies for `anon` and `authenticated` | None, so all direct access is refused |
| Access | Service key, held only by the API |

On the free plan a file cannot exceed 50 MB ([Supabase file limits](https://supabase.com/docs/guides/storage/uploads/file-limits)). The current code allows video up to 2 GB, so **video answers need either a paid plan or a lower limit.**

## Environment variables (API only)

| Name | Purpose |
|---|---|
| `SUPABASE_URL` | Project address |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret. Never in the web app, the repository or logs |
| `SUPABASE_ASSIGNMENT_BUCKET` | Bucket name |

`STORAGE_SIGNING_SECRET` and `PRIVATE_STORAGE_BASE_URL` are not needed for assignment files.

## Upload and download

1. `POST /assignment-uploads/initiate` with the **assignment ID**. The API checks the student is targeted and the assignment is open, validates type and size, writes a row (`DRAFT`, `PENDING`) and returns a signed upload link for a path it chose.
2. The browser uploads to that link. Supabase upload links last **2 hours** and cannot be revoked one by one ([reference](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl)).
3. `POST /assignment-uploads/complete`. The API asks storage for the object, checks its real size and type and its first bytes, then marks the row `READY`. Repeating the call changes nothing.
4. Attach to the submission: own, verified files only.
5. Download: the access rule from Phase 2, then a signed link lasting 5 minutes.

## Database impact

**No migration** for the storage lifecycle: `DRAFT` and `READY` are already allowed. The Prisma default `ACTIVE` should be removed in code. Whether virus scanning needs a migration depends on decision 2 below.

## API and frontend changes

| Change | Detail |
|---|---|
| Storage adapter | Real Supabase calls behind the existing class; plain HTTPS, so no new library |
| Initiate | Add `assignmentId`; save `DRAFT` |
| Complete | Verify the stored object instead of refusing |
| Attach | Require a verified file |
| Frontend | Send the assignment ID; add drag-and-drop and the size limit text. Picker, progress, cancel, retry and remove exist |
| Cleanup | Delete rows and objects left unfinished after 24 hours |

## Decisions needed from you

1. **Approve Supabase Storage** and creating the private bucket. You would create it and add the three variables to the API host; I would not handle the key.
2. **Virus scanning.** None exists. Choose one:
   - **A (simplest):** accept checked files without scanning and record them as `CLEAN`, with the limitation written down. Tutors would open unscanned files.
   - **B:** add a status such as `UNSCANNED` and show a warning. Needs a database migration.
   - **C:** add a scanning service. A new provider, with cost.

   I recommend B, so the record never claims a scan that did not happen.
3. **Size limit:** confirm 50 MB and no video answers for now.

## Risks

| Risk | Mitigation |
|---|---|
| Service key leaks | API only; rotate in the dashboard |
| Unscanned malicious file | Type and content checks; decision 2 |
| Free storage fills (1 GB, per Supabase pricing) | Monitor; cleanup; attempt limits |
| Upload link used after access is withdrawn | Attach and download are re-checked |
| Supabase cannot be tested locally with the current throwaway database | A test bucket in a separate Supabase project is needed for real storage tests |

## Rollback

Remove the three variables and redeploy the previous API version: uploads are refused again, and written answers keep working. The bucket and rows can stay. No schema change to reverse under option A or C.

## Not covered

Lesson video and file hosting. The same adapter could serve it later as a separate, approved change.
