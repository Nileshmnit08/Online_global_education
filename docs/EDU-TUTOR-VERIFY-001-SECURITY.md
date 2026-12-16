# EDU-TUTOR-VERIFY-001 — Security

Every rule below is enforced by the API. The web page hides buttons for convenience only; each rule is also tested by calling the API directly (`tutor-verification.db.spec.ts`, real PostgreSQL, real guards, real JWTs).

## 1. Access matrix (verified)

| Caller | `GET /tutors/me/verification-status`, `POST /tutors/me/submit`, `/tutors/me/documents` | Admin decision endpoints |
|---|---|---|
| No token | 401 | 401 |
| Student | 403 | 403 |
| Parent | 403 | 403 |
| Tutor (own profile only) | allowed | 403 |
| Admin roles other than `SUPER_ADMIN`, `PLATFORM_ADMIN`, `ACADEMIC_MANAGER` | 403 (role guard) | 403 (role guard; **NOT TESTED** here for each other admin role; the guard is unchanged existing code) |
| `SUPER_ADMIN`, `PLATFORM_ADMIN`, `ACADEMIC_MANAGER` | n/a | allowed (not on their own application) |

The `/tutors/me/*` routes carry no tutor id: the profile is the one that belongs to the token's user, so Tutor A has no way to name Tutor B's profile. Tested: B's status, documents and submission are never changed or exposed by A's calls.

## 2. Rules and how each is enforced

| Rule from the sprint | Enforcement | Test |
|---|---|---|
| Only an authenticated tutor submits their own profile | `@Roles('TUTOR','TEACHER')` plus lookup by token user | access group; isolation group |
| No self-approval | `approve`/`reject`/`request-information`/`suspend` compare reviewer and tutor and answer 403 (the last two were added here) | "tutor who is also an administrator cannot decide their own application" |
| Tutors cannot modify admin decisions or notes | a tutor has no route that writes a review; the document DTO whitelist rejects `verificationStatus`, `reviewedBy`, `rejectionReason`; status is changed only by the conditional update in `submit` | documents group |
| Only authorised admin roles decide | `AdminTutorsController` role guard (unchanged) | access group |
| Backend validates everything | completeness recomputed on every submit from stored rows; declaration required; status gate; the web sends only `{declarationAccepted:true}` | incomplete / retry-after-requirement-removed tests |
| Document ownership, private access | reference must be `private/tutors/<own tutor id>/<name>`; other tutor's folder, `..`, URLs, public paths refused; `storageReference` and `reviewedBy` never returned to the tutor | documents group, "no storage path leaks" |
| No unnecessary sensitive data | status payload 0.8 KB: statuses, dates, the tutor-facing message, requirement codes; no document names, no reviewer identity, no `reviewNotes` | status payload assertions |
| Duplicate and concurrent submission | one conditional `UPDATE … WHERE verification_status IN (submittable)`; the loser re-reads and answers as a duplicate; `submittedAt` is written once | "8 simultaneous submissions": exactly one writer, one `submittedAt`, 8 successful answers |
| Button visibility not relied upon | all of the above are API checks; the mocked and real browser specs also assert the button is absent when it should be, while the DB spec posts directly | both layers |
| File validation | type allow-list and 1 B – 10 MB (existing DTO), 20 documents per tutor | oversized, wrong mime, cap tests |

## 3. Privacy of reviewer notes
A reviewer has two text fields. `reviewNotes` is internal and is **never** returned to a tutor. `additionalInformationRequested` is the message to the tutor. The status endpoint returns only the second, and only while it belongs to the current status (so a stale message disappears after resubmission or approval). `reject` now accepts that tutor-facing reason as well; previously a rejection reason was only stored internally, so a rejected tutor could never learn why. Tested: a note marked "INTERNAL" is absent from the tutor's response body.

## 4. Mutation check (do the tests actually protect the rules?)
Each rule was deliberately broken in the source, the DB spec was run, and the source was restored byte-for-byte (`mutation-check.txt`):

| Mutation | Failing tests |
|---|---|
| M1 conditional update ignores status | 1 |
| M2 a pending profile is resubmitted | 2 |
| M4 any `private/tutors/…` path accepted | 3 |
| M5 reviewer notes shown to tutor | 2 |
| M6 `canSubmit` ignores missing items | 2 |
| M7 completeness check removed | 3 |

All six were caught. (M3, a draft guard on admin decisions, was dropped with that guard; see §5.)

## 5. Known gaps — not hidden, not fixed here
| ID | Gap | Effect | Needs |
|---|---|---|---|
| S1 | **Admin can decide a never-submitted profile** (approve a `DRAFT`). Existing behaviour, relied on by `tutor-expertise.db.spec.ts` | An admin action, not a tutor one. A tutor cannot reach it. | Business decision, then change the dependent test setup |
| S2 | **No content scanning** of documents (type is the declared MIME, not sniffed) | A mislabelled file could be registered | Real storage + scanner (D1) |
| S3 | **No storage backend or signed URL for tutor documents.** The adapter signs a placeholder host and serves other modules only | No tutor document can be uploaded or opened through the product, so the "private URL access" rule has nothing to guard yet; the reference format and the ownership check are in place for when it exists | Storage integration |
| S4 | **No admin action that reviews a single document or sets `UNDER_REVIEW`** | Documents stay `PENDING`; "Under review" is displayed but never set | Admin API + UI |
| S5 | **Admin console cannot send a message** | Reviewers must call the API to give the tutor a reason; the tutor card shows a neutral line if none exists | Admin UI change |
| S6 | Resubmission after `REJECTED` has no limit or delay | Repeated resubmission is possible | Business rule |
| S7 | `GET /tutors/me/profile` still writes the completion percentage on read (existing) | Unchanged by this sprint; the new status endpoint does not write | Optional follow-up |
| S8 | Production behaviour, rate limits and real Supabase | NOT TESTED | Needs approval to test |

## 6. What was not touched
Authentication, JWT handling, role guards, CORS, throttling, environment variables, schema and migrations, the admin portal, and all other modules.
