# EDU-WEB-013 — Tutor Reviews, Ratings, Feedback & Teaching Performance

**Status: NOT COMPLETE.** The review pages, response form and rating analytics are built and verified. Attendance, class counts, course-wise ratings, review-status visibility and several trends cannot be built, because the backend has no data or API for them. Nothing is committed; no migration was written or applied; no live data was touched.

## 1. What was built

| Route | Components | Content |
|---|---|---|
| `/tutor/reviews` | `TutorRatingCard`, `PerformanceFilters`, `TutorReviewList`, `TutorReviewCard`, `RatingDistributionChart` | Rating card, filters (rating, published date range, response status), sort (newest/oldest/highest/lowest), “Load more” (10 per step), distribution and aspect charts |
| `/tutor/reviews/[reviewId]` | `TutorReviewDetails`, `TutorResponseForm` | One published review, response create/edit |
| `/tutor/performance` | `TutorPerformanceOverview`, `TeachingInsights` | Six cards, distribution, evaluation quality, engagement, insights |
| `/tutor/performance/courses` | `CoursePerformanceTable` | Own courses only |
| `/tutor/performance/trends` | `PerformanceTrendChart`, `TeachingActivityChart`, `AttendanceTrendChart` (an “unavailable” note) | Monthly rating, volume, evaluations; date-range filter |

Files: `src/lib/reviews.ts` (pure rules), `src/hooks/reviews.ts`, `src/components/tutor/reviews/{charts,reviews,performance}.tsx`, the five pages, and a `/tutor/performance` → Reviews nav mapping in `portal-shell.tsx`. Every chart has an `aria-label` summary and a “View as a table” alternative.

## 2. API mapping

All routes are under `api/v1/tutors/me`, require a JWT and resolve the tutor from the token. There is no `@Roles` guard, so a student token gets 404 “Tutor profile not found” (existing gap G2). Envelope `{data, meta, error}`.

| Route | Method | Request | Response | Rules / errors |
|---|---|---|---|---|
| `/reviews` | GET | none | `{reviews:[{id, tutorId, overallRating, reviewTitle, reviewText, reviewLanguage, anonymousPublicDisplay, publishedAt, dimensions[{dimensionCode, ratingValue}], response}]}` | **PUBLISHED only**, newest first, no pagination. 401 anonymous, 404 no profile. |
| `/reputation` | GET | none | `{averageRating\|null, totalPublishedReviews, ratingDistribution{1..5}, dimensionSummary, calculatedAt}` | Platform snapshot. Recalculated on publish, reject, hide, upheld dispute and edit. Written on first GET if missing. |
| `/reviews/:id/response` | POST, PUT | `{responseText}` ≤ 2000 | response row | 400 not published, 400 over 2000 or malformed id, 403 another tutor’s review, 404 unknown id. |
| `/reviews/:id/dispute` | POST | `{disputeReason, supportingEvidenceReference}` | dispute | Exists; not used by this sprint. |

Moderation (publish, reject, hide) is admin-only and not exposed to tutors. The web app never sends anything but `responseText`, and never changes a review.

## 3. Backend gap report

Verified in code and probed on the throwaway database (`reviews-probe.txt`).

1. **No attendance, no class or session records** (same as EDU-WEB-011/012). Average attendance, completed, scheduled and cancelled classes, and teaching hours are unavailable. Shown as “—”.
2. **Reviews carry no course.** An entitlement points at `completed_session_id`, a bare uuid with no foreign key. Course filter, course-wise rating and course-wise trend are impossible.
3. **No review can arise in practice.** Entitlements are issued only by completed-session workflows, and sessions do not exist.
4. **Schema contradiction.** On a database built from the repo migrations, `tutor_reviews.tutor_id` still references the legacy `tutors` table (0001, left in place by `CREATE TABLE IF NOT EXISTS` in 0023). The API stores a `tutor_profiles` id. A review insert fails unless a matching `tutors` row exists. I had to add one in the fixtures. This is not yet checked against live Supabase, which I left untouched; it should be checked there before any review feature depends on it.
5. **Tutors cannot see moderation state.** No status, no submitted date, nothing for pending, rejected or hidden. So “unpublished vs missing” cannot be told apart, and the status filter is not offered. A review id that is unpublished or someone else’s gives an identical “not found”.
6. **No review-detail endpoint.** Details are found in the list.
7. **No pagination, filtering or sorting on the server.** Done in the browser (all published reviews are loaded).
8. **Response policy is thin.** No minimum length (the API stored a blank response: probe), POST over an existing response silently overwrites, PUT with none creates one, and no history is kept. The UI refuses blanks, uses POST then PUT, and warns that saving replaces the earlier text. No edit window exists.
9. **No trend or aggregation endpoints and no academic-year calendar.**
10. **No student identity for tutors** (correct for privacy). Reviews show “name not shown to tutors”.
11. No `@Roles` guard on tutor routes (G2); the dispute endpoint has no published check or duplicate guard.

## 4. Calculation methodology

| Figure | Source and rule |
|---|---|
| Overall rating | `/reputation.averageRating`. If no snapshot data, mean of published list, rounded to 2 places. `null` shows “—”, never 0. |
| Total reviews, five-star count and % | Snapshot count and distribution. The page warns if the snapshot count differs from the list. |
| Distribution | Snapshot 1–5 counts, percentage = count ÷ total (2 places). |
| Student feedback | Published reviews with non-blank title or text. |
| Aspect averages | Mean of `dimensions[].ratingValue` per code, with count. |
| Evaluation completion | Submissions with a published evaluation ÷ submitted, excluding `RETURNED_FOR_REVISION`, over the tutor’s own assignments (30 newest). |
| Turnaround | Published evaluation `evaluatedAt ?? publishedAt` minus `submittedAt`; median; oldest waiting = now minus oldest pending submit. |
| Course table | Students from `/analytics/tutors/me/courses/:id`; assignments, submissions, evaluated, waiting, median from the tutor’s own assignments. Rating, reviews, classes, attendance are “—”. |
| Monthly trends | Calendar month of `publishedAt` in the browser time zone (stated on the page); empty months are gaps. A trend needs ≥ 2 months with reviews; months with < 3 reviews are flagged. |
| Insights | Five fixed rules, each with its basis and evidence links: awaiting responses; 1–2 star reviews; last 90 days vs the previous 90 (≥ 3 reviews each, < 0.3 = similar); aspect gap (≥ 3 ratings each, ≥ 0.5 apart); evaluation backlog. No text analysis, no sentiment, no labels. |

## 5. Security and privacy results

Probe against the throwaway API (all as expected):

- Anonymous: 401 on reviews and reputation.
- A tutor sees only their own published reviews; other tutor’s review text and unpublished texts (pending, rejected, hidden) never appear in the API response or any page. Responses carry no student id, no reviewer id, no status.
- Cross-tutor response: POST and PUT 403 (both directions). Response to pending, rejected or hidden review: 400. Unknown id 404. Malformed id 400.
- Student token: 404 (no profile). Student browser accounts are redirected from all four tutor review/performance routes.
- Hidden or removed response: the form is not offered.
- The production bundle scan found no secret values (105 files, 0 hits).

## 6. Test results

- `tsc --noEmit`: exit 0.
- Vitest: 242 pass (21 new in `tests/reviews.test.ts`: aggregation, distribution, listing, filtering, sorting, time zones, response validation, course calculation, monthly trends, insufficient data, insights; expected values worked out by hand from the fixtures).
- Production build: succeeds; all five routes present.
- Mocked Playwright `e2e/tutor-reviews.spec.ts`: 29 pass (overview, distribution with table, evaluation quality, insights, empty state, summary failure, list/pagination/filters/sort, API failure/no profile/forbidden, details, not found, blank/over-long refusal with nothing sent, POST then PUT, 400/403/500 never shown as saved, hidden response, courses, trends, insufficient data, date range, mobile no-overflow on all five routes, section tabs).
- Full mocked suite (before a one-word wording change to “1 star”): 371 pass, 74 skipped, 0 failed.
- Seeded real-API `e2e/tutor-reviews-seeded.spec.ts`: 7/7, repeated three times from a re-seeded database. Fixtures are synthetic and labelled `SEEDED-TEST-REVIEW`, on throwaway PostgreSQL only.
- Regression on fresh databases: tutor-seeded 9, tutor-courses-seeded 7, students-seeded 7 pass. Two suites run back to back on one database, or immediately after a login, showed three failures that passed when rerun alone (suite state and login throttling); they are noted, not hidden.
- Not run: tests of rating calculation “from incomplete records” beyond the null/zero rules above, and review-text length edge cases beyond 2000.

## 7. Screenshots

`docs/frontend/screenshots/edu-web-013-{performance,reviews,review-response,review-not-found,courses,trends}-{desktop,mobile}.png`.

## 8. Acceptance status

Met: overview from real records, distribution, reviews list, filters/sort/load more (rating, date, response), details, response form, own-course table, trends with insufficient-data handling, insights, privacy, errors, charts with alternatives, mobile layout.
Not met, blocked by backend: attendance, completed/scheduled/cancelled classes, teaching hours, course filter, course-wise rating, review-status filter, attendance/class/course-rating trends, academic-year filter.

Next sprint EDU-WEB-014 is not started.
