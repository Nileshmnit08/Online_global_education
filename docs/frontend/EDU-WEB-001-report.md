# EDU-WEB-001: Frontend foundation and four portals

Date: 11 December 2026. Not deployed. No database schema or data changes.

## Status

The app in `apps/web` has the public pages, login and registration, and the four portals with
every sidebar entry. Several dashboard cards say "not connected" or "not available" because
the API has no data for them (see below).

## Test results

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | Pass |
| Production build | Pass |
| Unit tests (validation, role access, API client) | 20 of 20 |
| Browser tests, mocked API (route protection, role navigation, forms, loading/empty/error, 360/768/1280 px) | 33 of 33 |
| Browser tests, real API (registration, login, logout, reload, all four portals) | 7 of 7, no failed API calls |
| Dev mode with the normal API on Supabase: health, public course and tutor lists, page loads | All 200; unknown page 404 |
| Database credentials or keys in the browser bundle | None found |

The real-API tests used the built NestJS API with a **disposable local PostgreSQL 17.12**
with the repository migrations applied, not Supabase. Registration and login through this web
app have **not** been run against Supabase, because test accounts there cannot be deleted.

Screenshots are in [screenshots/](screenshots/). Accounts named "Demo" in them are disposable test accounts.

## API integration

All paths are under `/api/v1`.

| Screen | Endpoints |
|---|---|
| Login, registration, session | `identity/register`, `login`, `refresh`, `logout`; `PUT users/me/profile` (name) |
| Password recovery, email check | `identity/password/*`, `identity/verify/email/confirm` |
| Courses, tutors (public) | `courses/catalogue`, `discovery/tutors/search` |
| Student dashboard | `learning/progress/summary`, `students/me/assignments`, `examinations`, `learning-activity`, `notifications` |
| Tutor dashboard | `tutors/me/profile`, `reputation`, `availability/calendar`, `analytics/tutors/me/students` |
| Parent dashboard | `parents/me/dashboard` |
| Admin dashboard | `admin/users`, `courses/catalogue`, `health`, `admin/tutors/applications`, `admin/tutor-services`, `content/reviews`, `admin/tutors/leave-requests` |
| Profile and settings | `users/me/profile`, `users/me/completion`, `identity/verify/status` |

## Reused components (22)

- From `public-web`: PasswordRecoveryFlow, ProfileAndSettingsPage, StudentLearningDashboard,
  StudentAssignmentsWorkspace, StudentAnalyticsDashboard, StudentNotificationCentre,
  TutorAssignmentsConsole, TutorReputationAndReviews, TutorAvailabilityCalendar,
  TutorOnboardingPortal, TutorServicesDashboard, ParentFamilyDashboard, ParentMonitoringDashboard.
- From `admin-web`: AdminUserManagementPage, AdminTutorVerificationConsole, AdminTutorServicesQueue,
  AdminTutorPublicationQueue, AdminReviewModerationQueue, AdminLeaveManagement, AdminModerationQueue,
  AdminLearningContentConsole, AdminAnalyticsDashboard.

Their source files were not modified. Their visual style differs somewhat from the new shell.

## Unavailable in the backend

| Missing | Effect |
|---|---|
| Live classes | "Not available yet" in all portals |
| Payments and earnings | Tutor Earnings is a placeholder |
| Tutor's own course list | Tutor "Active Courses" shows a dash |
| Parent view of assignments, examinations, results and progress | Sections report "not connected" or "not shared" |
| Parent activity feed | Card says not connected |
| Sign-up history, user totals, system monitoring | No User Growth chart; user counts stop at "50+" |
| Institution list | Institutions page is a placeholder; admin reports need a typed institution ID |
| Google and Microsoft sign-in | Buttons omitted |

## Not verified

- Password reset, mobile OTP and email verification end to end. Email and SMS providers are mocks, so nothing is delivered.
- Save and submit actions inside the reused screens (for example tutor submission or admin approvals).
- Screens with real courses, enrolments, assignments, examinations or students. The test data had none.

## Needs a decision or follow-up

1. **Terms and privacy.** The registration checkbox is enforced in the browser only; the API does not store consent, and both policy pages are placeholders.
2. **Administrator setup.** There is no supported way to create the first administrator.
3. **Guardian invitations.** `POST parents/me/invitations` returns the invitation token to the person who sent it. Review this before real children's accounts are linked; I did not test whether it can be misused.
4. **Known database constraints** from the earlier audit still block assignment submission and exam attempts (proposed migration 0030, not applied).
5. **CI** does not cover `apps/web` yet.
6. shadcn/ui was not installed; the small set of UI parts is written directly with Tailwind.
