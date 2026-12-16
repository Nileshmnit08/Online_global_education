# EDU-PERF-001 — Frontend audit

Scope: Next.js app (`apps/web`), all four portals. Evidence is from a production build in Edge; see BASELINE for method and limits.

## What is healthy (no change needed)
- **Rendering metrics are not the problem.** FCP/LCP were 72–504 ms in the baseline on every page except the tutor pages whose LCP was held back by the request storm (1.2–1.3 s). All are under the 2.5 s target. CLS is 0 on most pages.
- **Request cancellation and timeouts exist.** `lib/api.ts` aborts on navigation (`AbortSignal.any`) and times out at 15 s; 4xx and timeouts are not retried; `retry` is capped at 1.
- **Caching defaults are sensible.** React Query `staleTime` 30 s; per-user query keys (`[user.id, path]`), so one user's data cannot be served to another.
- **Interaction feedback exists.** `useMutation` is used in 28 files and pending/busy state appears in 76 files. Measured: the login button is disabled/busy within 88–123 ms of a click (polling overhead included) while the server is held for 1.5 s; the "Add subjects" dialog opens in 85–138 ms.
- **Polling is modest and visibility-aware:** class lists 30–60 s, inbox 20 s (React Query does not poll hidden tabs by default).
- **JS size:** 3.2 MB of chunks on disk in total; the five largest are 224, 162, 142, 127, 110 KB (raw). Pages load ~8 KB of *new* JS after the shared chunks are cached. No oversized single-page bundle was found, so **no bundle work was done** (per "no broad P2/P3 refactoring without evidence"). Raw sizes: `bundle-chunks.json`.

## Findings

| # | Finding | Evidence | Priority | Status |
|---|---|---|---|---|
| F1 | **Tutor pages fire one request per course.** `useTutorCourses` (used by dashboard, My Courses, Students, Performance, course detail, curriculum) called `GET /analytics/tutors/me/courses/:id` once per course. With 40 courses: 47–54 requests and 39 duplicate-pattern calls per page, 18–24 s of summed server time, 190–303 KB. | `comparison-pages.md` | **P0** | **Fixed**: one `GET /analytics/tutors/me/course-learners`. 12 requests, 0.7 s summed, 149 KB on the dashboard. |
| F2 | **Student pages fire one `/courses/:id` request per enrolled course** just to show the subject (`useCourseSubjects`): 10 extra requests on every student page that lists courses. | `dupe` probe: 10× `GET /courses/:id` on dashboard, courses, analytics | **P1** | **Fixed**: subject, level and hours now arrive in the `/learning/courses` response the page already loads. Courses missing from that list (an old assignment on an un-enrolled course) still fall back to the single request. 0 per-course requests measured. |
| F3 | **Search boxes send a request per keystroke** (messages inbox search; class history filter). | code: query key includes the raw text | P2 | **Fixed**: `useDebounced` (350 ms) on the text inputs only; dropdowns and dates still apply instantly. See `search-debounce-check.json`. |
| F4 | **Layout shift from skeletons that are shorter than their content.** `/tutor/profile/edit` CLS 0.273; student dashboard 0.179. | layout-shift sources recorded | P2 | **Partly fixed**: `LoadingState` reserves `min-h-32` (and 12 rem for the subjects card). Profile edit 0.273 → 0.215, dashboard 0.179 → 0.149, courses 0.027 → 0.007. **Still above the 0.1 target** on those two pages: remaining shifts come from sections that mount after data (profile-photo and "controlled by the platform" cards, dashboard assignments card). Left for EDU-PERF-002 with per-section skeleton heights. |
| F5 | **Every route is server-rendered on demand (`ƒ`)**, including public pages (`/`, `/about`, `/terms`, `/privacy`, `/courses`). | `next build` route table (`after-next-build.txt`) | P2 | Not changed. TTFB was 13–44 ms locally, so no urgency; on Vercel it means a function invocation (and possible cold start) per public view. Recommend static/ISR for the genuinely static pages after checking why the root layout is dynamic. |
| F6 | **Duplicate GETs from `refetchOnMount: 'always'`** on the student dashboard (`learning/history` ×2, `enrolments/me/courses` ×2). | dupe probe | P3 | Not changed (2 duplicates; each is cheap). |
| F7 | **`GET /tutors/me/students` returns 81 KB** (one row per student per course, no pagination). | `after-final-api.json` | P2 | Not changed; needs a contract change. |
| F8 | **`POST /identity/refresh` is limited to 10/min per client** and runs on every hard navigation (reload, new tab, opening a link in a new tab). Users behind one IP (a school) share it. | crawl hit 429 on refresh until paced | P2 | Not changed (security setting). Recommend reviewing the limit/key (per user or session rather than IP). |

## Interaction and navigation audit — pages requested in the sprint
Tutor Dashboard, My Courses, Profile, Create My Course, Assignments, Live Classes; Student Dashboard and Course Catalogue (`/student/explore`); Parent Dashboard; Admin Dashboard were all loaded and measured (3 repetitions each). After the fixes every one settles in **0.70–0.88 s** (local), makes **0–16 requests**, and has no duplicate calls except the student dashboard (2) and profile (1).

## Not measured
- **INP** under real use: event-timing was recorded but the crawl only clicks the login button, so it is not a meaningful INP figure. Interaction latency was measured directly instead (above).
- **Cold start, real network, mobile CPU throttling, third-party scripts:** none of these were exercised.
