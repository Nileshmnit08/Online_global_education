# EDU-ADMIN-USERS-002: Users & Roles, performance and functional corrections

Status: implemented and verified locally. **Not committed, not pushed, not deployed.** All changes sit in the working tree beside the earlier uncommitted work.

Source of truth for defects: `docs/EDU-ADMIN-USERS-001-AUDIT-REPORT.md`. No defect was added that the audit did not find.

Legend: PASS = verified by a test or command run in this sprint. NOT TESTED = not run. BLOCKED = could not be run here. OPEN = needs a decision or a later sprint.

## 1. Defects and what was done

| ID | Defect (audit) | Result |
|---|---|---|
| C1 | Reject and Suspend acted on one click with a hard-coded note ("Action reject from Admin Console") | **Fixed, PASS.** Reject and suspend open a form with a mandatory reason (5 to 1000 characters, same rule as the server), then a confirmation. Approve asks for confirmation and an optional note. No invented note is sent by any tab (checked in Playwright). |
| C2 | Server decisions unguarded, non-atomic, any state to any state | **Fixed, PASS (in-memory and HTTP tests).** One conditional `UPDATE ... WHERE status IN (...)` plus the review row, in one transaction. Approve and reject only from SUBMITTED, UNDER_REVIEW, ADDITIONAL_INFORMATION_REQUIRED; suspend only from APPROVED. A losing request gets 409 with a plain sentence. Reject and suspend refuse a missing or short reason with 400. A reviewer cannot decide their own application. |
| H1 | Errors shown as an empty list | **Fixed, PASS.** Failure shows an error with "Try again". An empty list shows an empty state. They never look alike. |
| H2 | False empty state while loading | **Fixed, PASS.** Skeleton while loading; the empty text never appears during a load. |
| H3 | Double click sent two POSTs | **Fixed, PASS.** Per-application lock (a ref, so it answers at once), disabled controls, and the form closes. A double click on Approve sent exactly one POST. |
| H4 | Every action shown for every status | **Fixed, PASS.** Buttons follow the status (`decisionsFor`, tested for all seven statuses). |
| H5 | Six unbounded, over-fetching lists | **Partly fixed.** Tutor applications: server paging (`limit` 1 to 100, `offset`), slim `select`, counts by one `groupBy`, page-size selector. Users list: page-size selector (25/50/100), `profile` narrowed to the two name fields. The other five tab endpoints are still unpaged on the server: see section 4. |
| H6 | No counts, stale completion, "No headline" / "Unnamed Tutor" | **Fixed, PASS.** Counts per status come from the server. Completion is computed at read time from the section counts. Honest fallbacks: name, then email, then "Name not provided yet"; "No headline written yet". |
| H7 | Inconsistent role gates, no `@RequirePermissions` | **OPEN, not changed.** Product decision (see section 4). |
| M1 | Tab not in the URL | **Fixed, PASS.** `?tab=` is the single source of truth; reload, shared link and back button agree. Arrow keys move between tabs. |
| M2 | Six tabs never cache | **Fixed, PASS.** All tabs use the React Query layer (30 s fresh). Switching back to a tab within that time sends no request (tested). |
| M3 | No AbortController or cleanup | **Fixed.** Requests go through `api()` with the caller's abort signal plus the 15 s timeout. The search debounce clears its timer on every change and on unmount. No polling exists on these tabs, so there is nothing to suspend when hidden. |
| M4 | Rows lacked tutor identity | **Fixed, PASS.** Name and email on every row. |
| M5 | Raw enums on screen | **Fixed, PASS.** `statusLabel` for every status, and a readable fallback for unknown values. |
| M6 | Users tab: flash on every change, no page-size selector, unscoped `invalidateQueries()` | **Fixed, PASS.** `keepPrevious`, page-size selector, invalidation limited to `/admin/users*` (tested: a Users mutation sends no tutor-list request). |
| M7 | Deactivation reason not required on the server | **Fixed, PASS.** Single deactivate and bulk suspend now need a reason on the server (400) and in the UI. |
| M8 | Per-tutor panel waterfall | **OPEN, not changed.** Low value; not part of the listed tabs. |
| M9 | Non-transactional role change | **OPEN, not changed.** Not reproduced as a failure this sprint. |
| L1 | CSV object URL revoked at once | **Fixed.** Revoked after 10 s. Not exercised in a browser download test: NOT TESTED. |
| L2 | `profile: true` over-fetch | **Fixed.** |
| L3, L4 | Hard-coded role list; hidden-tab token refresh | **OPEN, not changed.** |

Also fixed while in these files: the moderation "Restrict conversation" button used to act on one click. It now asks first. Rejected, hidden, suspended and similar actions on the four other queues now need confirmation, and reject and suspend on services and publications need a reason.

## 2. What changed

### API (`services/api`)
- `tutors.service.ts`, `tutors.repository.ts`, `tutors.interfaces.ts`, `tutors.dto.ts`: paged applications list with counts; atomic `decideVerification`; state rules; mandatory reasons; read-time completion.
- `users.repository.ts`, `users.service.ts`, `user-search.ts` (new): free-text search by email, phone, or every word of first and last name ("Asha Rao" now matches); slim `profile` select; deactivation reason required.
- `account-admin.service.ts`: bulk suspend needs a reason (checked after the last-super-admin rule, so that refusal still wins).
- No Prisma schema change, no migration, no index.

### Web (`apps/web`)
- `lib/adminQueues.ts` (new): all rules as pure functions (paths, paging, labels, tones, decisions per status, reason checks, optimistic change and its rollback, error mapping, queue config).
- `components/admin-users/verification.tsx`, `moderation-queues.tsx`, `queue-parts.tsx` (new). `accounts.tsx` and `app/admin/[section]/page.tsx` updated.
- Removed six components that held the defects and were referenced only by that page: `AdminTutorVerificationConsole`, `AdminTutorServicesQueue`, `AdminTutorPublicationQueue`, `AdminReviewModerationQueue`, `AdminLeaveManagement`, `AdminModerationQueue` (in `apps/admin-web/src/components/tutors/`). They are in git history.

### Behaviour worth knowing
- **Optimistic update with rollback** only for status changes. The row shows its new status and the counts move at once. On any failure the exact earlier list is restored and a plain message is shown. The server answer then refreshes only the list that was changed.
- **No automatic retry of a decision.** A failed POST is sent once (tested with a 500: one request after 2.5 s). Reads retry once with the default backoff, and never for 4xx or timeouts (existing rule in `providers.tsx`).
- **Offline:** while offline the previous list stays with an "You are offline" notice and loads again by itself on reconnect.
- **Timeout:** a list that never answers shows "The server is taking too long to answer" after 15 s, with "Try again".
- **No raw endpoint or server text** reaches the screen: tested with Prisma-style, stack-trace and `/api/v1` messages.

## 3. Test results

| Check | Result |
|---|---|
| API `tsc --noEmit` | PASS (exit 0) |
| API full Jest | PASS: 94 suites, 406 tests passed; 31 suites skipped (need a database) |
| Web `tsc --noEmit` | PASS (exit 0) |
| Web Vitest | PASS: 486 passed, 2 skipped (baseline 450; +36 in `tests/adminQueues.test.ts`) |
| Web `npm run build` | PASS |
| Playwright `admin-queues.spec.ts` (new, 41 tests) and `admin-accounts.spec.ts` (existing, 8) | PASS: all 49 |
| Full Playwright suite (906 tests, 63 files) | 2 failures outside this sprint's files, see section 6; all others passed or were skipped by their own conditions |

New API tests: `admin-tutor-decisions.spec.ts` (state rules, atomic review row, concurrent double-approve, self-approval, reasons, list, counts, search), HTTP cases appended to `tutors.integration.spec.ts` (401/403, 400, 409, history), `user-search.spec.ts`, and cases in `users.service.spec.ts` and `account-admin.spec.ts`.

New Playwright coverage (mocked API, test records only): every tab; all five status filters; counts; per-status buttons; reject and suspend reasons; approve double-click; optimistic status; 409 rollback; 403 message; 500 on a decision (one request only); search and page size sent to the server; skeleton on slow load; 15 s timeout; offline and recovery; list errors on the verification tab and a queue; tab in the URL, reload, arrow keys, no refetch on return; no console error and no unexpected failed request across all seven tabs; 390 px and 1280 px layouts; users-tab page size, bulk reason, scoped refresh.

## 4. Open items and missing contracts (reported, not invented)

1. **Five endpoints have no server paging**: `/admin/tutor-services`, `/admin/tutor-publications`, `/admin/tutor-reviews`, `/admin/tutors/leave-requests`, `/admin/tutor-communication/reports`. The UI shows 25 rows and "Show more" (client-side), which limits the page but not the payload. Server `limit`/`offset` is the missing contract. The reports endpoint also has no status filter.
2. **The review endpoints take no note**, so a moderation reason cannot be recorded. Restricting a conversation records no reason either. The page says so.
3. **State rules on services, publications, reviews and leave are enforced by the UI only.** I read `approveLeave` on the server and it has no status guard (a cancelled request could be approved by a direct call). I did not read the others in detail. The atomic, guarded pattern used for tutor verification is the model for these.
4. **H7 (decision for the product owner):** the admin tutor controllers use `@Roles(...)` with inconsistent role lists, and none use `@RequirePermissions`. Whether `ACADEMIC_MANAGER` and `SUPPORT_AGENT` roles exist in the RBAC seed is not settled.
5. **Audit trail:** each tutor decision writes a `tutorVerificationReview` row (reviewer, status change, reason). I did not add an entry to the general account audit log for tutor decisions.
6. Open from the audit and untouched: M8, M9, L3, L4.

## 5. Not verified, and why

- **The new Prisma queries have not run against a database** (`listApplicationsPage`, `countApplicationsByStatus`, `decideVerification`, `freeTextWhere`). They type-check and their logic is covered by the in-memory repository, but there is no local PostgreSQL and I did not use live Supabase. The `*.db.spec.ts` suites are skipped here. **Run them against a throwaway database before deploying.**
- **No index and no migration was added.** Justifying an index needs `EXPLAIN` output from a real database. The search uses `contains` on the email, so it will not use a plain B-tree index; a `pg_trgm` index would be the option if the user table grows. Proposed only.
- **No live measurement** of timings or payload sizes. The "before" numbers in the audit are from a mocked API; the "after" numbers are the request counts and parameters asserted in Playwright.
- **No test against the live site.** The owner's live login test from EDU-ADMIN-001B (wrong password once, then a valid login) has still not been reported back, so the admin dashboard on the live site is unverified from my side.
- Creating and editing a user, role assignment and removal, and the audit-log screens are unchanged this sprint apart from the reason rules and the refresh scope. The existing `admin-accounts.spec.ts` still passes.
- CSV download in a real browser: NOT TESTED.

## 6. Full Playwright suite

Run once in full. Two tests failed, both in files this sprint did not touch, and both failed again when run alone:

- `e2e/home.spec.ts:29` expects `<html lang="en">` and gets `en-US`. This looks like the test browser's locale, not anything in the admin area.
- `e2e/dashboard.spec.ts:138` times out clicking the student **Dashboard** link in the student navigation.

I did not run these two against the code before this sprint, so I cannot say for certain they were already failing. Nothing in the diff touches the home page, the locale code or the student portal. They should be checked on a clean checkout before anyone treats them as caused by, or cleared by, this work.

## 7. Release notes (for when you authorise a commit)

- Needs: the API and web deployed together. The new web code calls `GET /admin/tutors/applications?limit&offset&query` and reads `counts` and `total`; an older API would show the first page without counts.
- Needs before deploy: run the `*.db.spec.ts` suites against a throwaway database.
- No migration. No environment change.
