# EDU-WEB-020 Security Report

**Status: PASS WITH LIMITATIONS.** Verified on throwaway local databases. Nothing is deployed, and the live system was not tested.

## Controls

| Requirement | Control | Verified by |
|---|---|---|
| Eligibility decided by the server | No route accepts a completion claim or a student ID; facts are read from lesson, enrolment, result and evaluation records | Database and browser tests |
| Own certificates only | Student taken from the token; another student's certificate is reported as not found (404); no token gives 401 | Database and browser tests |
| Held or unreleased results do not count | A pass needs `published_at`, `pass_status = PASS` and a published attempt | Database tests |
| No duplicates | Unique constraint on student and course; five simultaneous claims gave one certificate and one issue event | Database test |
| Unpredictable numbers | `OGE-` and 128 random bits | Database test (format) |
| Minimal public verification | Status, number, name, course, issuer, completion and issue dates. No email, phone, address, internal ID or revocation reason. 30 requests a minute | Database and browser tests; the limit itself was not load tested |
| Revocation | Administrator only; reason required; cannot be repeated or undone; recorded with actor and time | Database and browser tests |
| Admin routes | `SUPER_ADMIN` and `PLATFORM_ADMIN` only; a student gets 403 | Browser test |
| Direct database access | Row level security with no policies on the three new tables | Database test: a non-owner role sees no rows |
| PDF downloads | Authenticated, `Cache-Control: private, no-store`, generated per request, not stored | Browser test |

## Watch-time finding (C1)

**Partly fixed.** A video's watched time can no longer exceed the time since the student first opened the lesson (plus 5 seconds). What remains:

- This proves that time passed, not that the student watched. A script can open a lesson, wait, and then claim.
- Text lessons are still completed on the student's own confirmation.

The required examination is what certificates actually rest on.

## Remaining risks

| Risk | Note |
|---|---|
| The fix is not deployed | The live API still accepts instant completion until this is released |
| A student can put another person's name on their profile before claiming | Handled by revocation; there is no identity check |
| A certificate stays valid if its result is later withdrawn or changed | An administrator must revoke it |
| Verification rate limit behind the web proxy | Visitors may share one limit; not tested in the hosted setup |
| Changes to a course's certificate rule keep no history | Only the last editor and time are stored |
| Migration 0030 not confirmed on the live database | If missing, students cannot sit examinations, so none can earn a certificate. Check before release |
| Older tables lack row level security | Seen in migrations 0003 to 0030, not part of this sprint; worth checking in the Supabase Security Advisor |
| Dependency audit | 11 findings (7 high, 4 moderate) in existing packages; none from `pdfkit` |
